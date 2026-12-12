import 'dotenv/config';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_LOG_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXTENSIONS = new Set(['.log', '.txt']);
const MODEL_NAME = 'gemini-4-hydrogen';

const SAMPLE_LOGS_DIR = path.resolve(__dirname, 'sample_logs');
const LOG_PROCESSOR_SCRIPT = path.resolve(__dirname, 'backend', 'log_processor.py');
const TEST_ANALYZER_SCRIPT = path.resolve(__dirname, 'backend', 'test_analyzer.py');

interface SampleMeta {
  id: string;
  filename: string;
  title: string;
  category: string;
  expected_root_cause: string;
}

const SAMPLE_METADATA: SampleMeta[] = [
  {
    id: 'checkout_db_cascade',
    filename: 'checkout_db_cascade.log',
    title: 'Checkout 500 & PostgreSQL Timeout Cascade',
    category: 'Database Timeout',
    expected_root_cause:
      'PostgreSQL connection pool exhaustion (max_connections=100) causing 30s DB timeouts, payments-api retries, and checkout HTTP 500 responses.',
  },
  {
    id: 'nginx_upstream_502',
    filename: 'nginx_upstream_502.log',
    title: 'Nginx 502 Bad Gateway & Upstream Refused',
    category: 'Nginx / Proxy',
    expected_root_cause:
      'Backend upstream app-backend (10.0.12.44:8000) stopped accepting connections, causing Nginx connection refused (111), no live upstreams, and HTTP 502 bursts.',
  },
  {
    id: 'python_worker_traceback',
    filename: 'python_worker_traceback.log',
    title: 'Python Webhook Worker KeyError Traceback',
    category: 'Python Traceback',
    expected_root_cause:
      "Release v2.14.0 webhook handler expects missing key 'stripe_customer_id' in webhook_handler.py line 67, filling the dead-letter queue and halting processing.",
  },
  {
    id: 'api_gateway_rate_limit',
    filename: 'api_gateway_rate_limit.log',
    title: 'Redis Failover & Carrier API 429/504 Outage',
    category: 'API Failures',
    expected_root_cause:
      'Redis primary failover left clients writing to a read-only replica, causing a 98.2% cache miss stampede that exhausted upstream carrier-api rate limits (HTTP 429) and triggered 504 timeouts.',
  },
];

const SYSTEM_INSTRUCTION = `You are a senior Site Reliability Engineer (SRE) assisting an on-call engineer during a live production incident.
Analyze the preprocessed, deduplicated server log digest carefully.

CRITICAL ACCURACY RULES:
1. NEVER invent, fabricate, or assume log lines, timestamps, IP addresses, service names, or metrics that do not appear in the provided digest.
2. Clearly distinguish between:
   - confirmed_facts: statements directly observed in the log digest (cite timestamps and counts).
   - missing_information: specific telemetry or context absent from the logs that an on-call engineer must check.
   - likely_root_causes: ranked hypotheses from highest to lowest confidence_percent (integer 1-100), explicitly separating confirmed_evidence from hypothesis_explanation.
3. Assign overall_severity and all severity fields strictly from: "Critical", "High", "Medium", "Low".
4. Order incident_timeline strictly in chronological order based on observed timestamps.
5. Provide actionable, beginner-friendly debugging_steps (include concrete CLI/SQL/diagnostic commands where helpful) and practical recommended_solutions categorized as "Immediate Mitigation" or "Long-Term Prevention".`;

const ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    incident_title: {
      type: Type.STRING,
      description: 'Concise, specific title summarizing the production incident.',
    },
    overall_severity: {
      type: Type.STRING,
      enum: ['Critical', 'High', 'Medium', 'Low'],
    },
    incident_summary: {
      type: Type.STRING,
      description: 'Clear 2-4 sentence executive summary of what occurred based strictly on observed log facts.',
    },
    confirmed_facts: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Direct observations backed by timestamps and counts from the log digest.',
    },
    missing_information: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Important missing telemetry or unconfirmed context not present in the logs.',
    },
    incident_timeline: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          timestamp: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['Critical', 'High', 'Medium', 'Low'] },
          event: { type: Type.STRING },
          occurrences: { type: Type.INTEGER },
          is_confirmed_fact: { type: Type.BOOLEAN },
        },
        required: ['timestamp', 'severity', 'event', 'occurrences', 'is_confirmed_fact'],
      },
    },
    likely_root_causes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          confidence_percent: { type: Type.INTEGER },
          severity: { type: Type.STRING, enum: ['Critical', 'High', 'Medium', 'Low'] },
          component: { type: Type.STRING },
          confirmed_evidence: { type: Type.STRING },
          hypothesis_explanation: { type: Type.STRING },
        },
        required: [
          'title',
          'confidence_percent',
          'severity',
          'component',
          'confirmed_evidence',
          'hypothesis_explanation',
        ],
      },
    },
    debugging_steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          step_number: { type: Type.INTEGER },
          action: { type: Type.STRING },
          rationale: { type: Type.STRING },
          command_or_check: { type: Type.STRING },
        },
        required: ['step_number', 'action', 'rationale', 'command_or_check'],
      },
    },
    recommended_solutions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          timeframe: {
            type: Type.STRING,
            enum: ['Immediate Mitigation', 'Long-Term Prevention'],
          },
          description: { type: Type.STRING },
        },
        required: ['title', 'timeframe', 'description'],
      },
    },
  },
  required: [
    'incident_title',
    'overall_severity',
    'incident_summary',
    'confirmed_facts',
    'missing_information',
    'incident_timeline',
    'likely_root_causes',
    'debugging_steps',
    'recommended_solutions',
  ],
};

function isAllowedFilename(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return ALLOWED_EXTENSIONS.has(ext);
}

function runPythonJson(
  scriptPath: string,
  args: string[],
  stdinPayload?: Record<string, unknown>,
  timeoutMs = 10_000,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [scriptPath, ...args], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error('Python log processor timed out.'));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Failed to execute Python processor: ${err.message}`));
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (code !== 0) {
        try {
          const errObj = JSON.parse(stderr) as { error?: string };
          reject(new Error(errObj.error || `Python processor exited with status ${code}`));
        } catch {
          reject(new Error(stderr.trim() || `Python processor exited with status ${code}`));
        }
        return;
      }

      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error('Invalid JSON output received from Python log processor.'));
      }
    });

    if (stdinPayload !== undefined) {
      child.stdin.write(JSON.stringify(stdinPayload));
    }
    child.stdin.end();
  });
}

async function analyzeWithGemini(compressedText: string): Promise<Record<string, unknown>> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const prompt = [
    'Analyze the following preprocessed production incident log digest and generate a structured incident report.',
    'Do not fabricate any log lines, timestamps, or metrics that are absent from the digest.',
    '',
    compressedText,
  ].join('\n');

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_RESPONSE_SCHEMA,
        },
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Gemini returned an empty analysis payload.');
      }

      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (Array.isArray(parsed.likely_root_causes)) {
        parsed.likely_root_causes = [...parsed.likely_root_causes].sort(
          (a: Record<string, unknown>, b: Record<string, unknown>) =>
            Number(b.confidence_percent ?? 0) - Number(a.confidence_percent ?? 0),
        );
      }
      return parsed;
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      // Do not retry permanent client/auth errors
      if (
        errMsg.includes('API_KEY_INVALID') ||
        errMsg.includes('PERMISSION_DENIED') ||
        errMsg.includes('400') ||
        errMsg.includes('403')
      ) {
        break;
      }
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 700 * 2 ** attempt));
      }
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    throw new Error(
      'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
    );
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    throw new Error(
      'Gemini API rate limit or quota reached. Please wait a moment and retry, or check your quota in Settings > Secrets.',
    );
  }
  throw new Error(`Gemini API analysis failed: ${message}`);
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      processor: 'python3',
      model: MODEL_NAME,
    });
  });

  app.get('/api/samples', async (_req: Request, res: Response) => {
    try {
      const samples = [];
      for (const meta of SAMPLE_METADATA) {
        const resolved = path.resolve(SAMPLE_LOGS_DIR, meta.filename);
        if (!resolved.startsWith(SAMPLE_LOGS_DIR + path.sep)) {
          continue;
        }
        const content = await fs.readFile(resolved, 'utf8');
        samples.push({
          ...meta,
          content,
          line_count: content.split(/\r?\n/).filter((l) => l.trim()).length,
        });
      }
      res.json({ samples });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load sample logs.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/preprocess', async (req: Request, res: Response) => {
    const body = req.body as { logs?: unknown; filename?: unknown };
    const logs = typeof body?.logs === 'string' ? body.logs : '';
    const filename = typeof body?.filename === 'string' ? body.filename : undefined;

    if (filename && !isAllowedFilename(filename)) {
      res.status(400).json({
        error: 'Invalid file format. Please upload a .log or .txt file.',
      });
      return;
    }

    if (!logs.trim()) {
      res.status(400).json({
        error: 'No logs provided. Paste raw server logs or upload a .log/.txt file.',
      });
      return;
    }

    if (Buffer.byteLength(logs, 'utf8') > MAX_LOG_BYTES) {
      res.status(413).json({ error: 'Log input exceeds the 5 MB limit.' });
      return;
    }

    try {
      const preprocessed = await runPythonJson(LOG_PROCESSOR_SCRIPT, [], { logs });
      res.json({ preprocessed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Log preprocessing failed.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/analyze', async (req: Request, res: Response) => {
    const body = req.body as { logs?: unknown; filename?: unknown };
    const logs = typeof body?.logs === 'string' ? body.logs : '';
    const filename = typeof body?.filename === 'string' ? body.filename : null;

    if (filename && !isAllowedFilename(filename)) {
      res.status(400).json({
        error: 'Invalid file format. Only .log and .txt files are supported.',
      });
      return;
    }

    if (!logs.trim()) {
      res.status(400).json({
        error: 'No logs provided. Paste raw server logs or upload a .log/.txt file before analyzing.',
      });
      return;
    }

    if (Buffer.byteLength(logs, 'utf8') > MAX_LOG_BYTES) {
      res.status(413).json({ error: 'Log input exceeds the 5 MB maximum size.' });
      return;
    }

    let preprocessed: { compressed_text: string } & Record<string, unknown>;
    try {
      preprocessed = (await runPythonJson(LOG_PROCESSOR_SCRIPT, [], { logs })) as {
        compressed_text: string;
      } & Record<string, unknown>;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Python log preprocessing failed.';
      res.status(400).json({ error: msg });
      return;
    }

    try {
      const analysis = await analyzeWithGemini(preprocessed.compressed_text);
      res.json({
        filename,
        preprocessed,
        analysis,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini API analysis failed.';
      res.status(502).json({
        error: msg,
        preprocessed,
      });
    }
  });

  app.post('/api/run-tests', async (_req: Request, res: Response) => {
    try {
      const report = await runPythonJson(TEST_ANALYZER_SCRIPT, ['--json']);
      res.json(report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verification suite failed to run.';
      res.status(500).json({ error: msg });
    }
  });

  // Handle malformed JSON bodies cleanly
  app.use((err: Error, _req: Request, res: Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Incident Log Analyzer server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
