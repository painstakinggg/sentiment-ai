import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to run live AI inspections.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function resolveFreeTierModel(requested?: string): string {
  if (requested === 'gemini-3.1-flash-lite' || requested === 'gemini-4-hydrogen') {
    return requested;
  }
  return 'gemini-4-hydrogen';
}

export function mapThinkingLevel(level?: string, model?: string): ThinkingLevel | undefined {
  if (model === 'gemini-3.1-flash-lite') {
    if (level === 'LOW') return ThinkingLevel.LOW;
    if (level === 'MEDIUM') return ThinkingLevel.MEDIUM;
    if (level === 'HIGH') return ThinkingLevel.HIGH;
    return ThinkingLevel.MINIMAL;
  }
  if (level === 'LOW') return ThinkingLevel.LOW;
  if (level === 'MEDIUM') return ThinkingLevel.MEDIUM;
  return ThinkingLevel.HIGH;
}

export const AGENT_FINDINGS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Concise 2-sentence forensic summary of what this inspector observed across the supplied repository files.',
    },
    findings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Clear engineering title of the finding.' },
          severity: { type: Type.STRING, description: 'One of: Critical, High, Medium, Low.' },
          category: { type: Type.STRING, description: 'Concise category label (e.g., Error Handling, Secret Exposure, Missing Test Coverage).' },
          filePath: { type: Type.STRING, description: 'Exact repository file path from the supplied context.' },
          lineStart: { type: Type.INTEGER, description: 'Starting 1-indexed line number observed in the file.' },
          lineEnd: { type: Type.INTEGER, description: 'Ending 1-indexed line number observed in the file.' },
          snippet: { type: Type.STRING, description: 'Exact short code excerpt (1-4 lines) from the supplied file.' },
          description: { type: Type.STRING, description: 'Specific technical explanation referencing actual symbols/functions.' },
          recommendation: { type: Type.STRING, description: 'Actionable remediation step for the developer.' },
          confidence: { type: Type.STRING, description: 'One of: Verified, High, Moderate.' },
        },
        required: [
          'title',
          'severity',
          'category',
          'filePath',
          'lineStart',
          'lineEnd',
          'snippet',
          'description',
          'recommendation',
          'confidence',
        ],
      },
    },
  },
  required: ['summary', 'findings'],
};

export const TEAM_LEADER_REPORT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    executiveSummary: {
      type: Type.STRING,
      description: 'Concise 3-4 sentence executive engineering assessment grounded strictly in the deduplicated findings.',
    },
    overallPosture: {
      type: Type.STRING,
      description: 'One of: Critical Action Required, Elevated Risk, Moderate Risk, Sound Baseline.',
    },
    securityAssessment: {
      type: Type.STRING,
      description: '2-sentence assessment of security posture based on findings and scanner coverage.',
    },
    codeQualityAssessment: {
      type: Type.STRING,
      description: '2-sentence assessment of maintainability, bug risks, and architectural patterns.',
    },
    coverageAssessment: {
      type: Type.STRING,
      description: '2-sentence assessment of test suite presence, testability, and failure-point coverage.',
    },
    prioritizedActions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          priority: { type: Type.INTEGER },
          title: { type: Type.STRING },
          rationale: { type: Type.STRING },
          targetFiles: { type: Type.ARRAY, items: { type: Type.STRING } },
          effort: { type: Type.STRING, description: 'One of: Immediate, Short-Term, Planned.' },
        },
        required: ['priority', 'title', 'rationale', 'targetFiles', 'effort'],
      },
    },
  },
  required: [
    'executiveSummary',
    'overallPosture',
    'securityAssessment',
    'codeQualityAssessment',
    'coverageAssessment',
    'prioritizedActions',
  ],
};
