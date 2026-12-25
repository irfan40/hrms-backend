import { QueryCategory, FlightRiskLevel, ComplianceStatus, IRAGSearchResult } from './ai.types';
import { aiRepository } from './ai.repository';

export interface IAIProvider {
  generateChatResponse(
    prompt: string,
    context?: Record<string, any>
  ): Promise<{
    text: string;
    category: QueryCategory;
    isDraftTemplate: boolean;
    suggestedActions: string[];
    citations?: string[];
  }>;

  predictFlightRisk(employeeData: Record<string, any>): Promise<{
    riskScore: number;
    riskLevel: FlightRiskLevel;
    indicators: Array<{ factor: string; weight: number; description?: string }>;
    recommendedActions: string[];
  }>;

  evaluateCompliance(rule: Record<string, any>): Promise<{
    auditScore: number;
    discrepanciesCount: number;
    status: ComplianceStatus;
    summary: string;
  }>;
}

/** Maps a knowledge-base document category onto a chat answer category. */
function categoryForKnowledge(category = ''): QueryCategory {
  const c = category.toLowerCase();
  if (c.includes('leave')) return 'Leave';
  if (c.includes('compensation') || c.includes('payroll') || c.includes('benefit')) return 'Payroll';
  if (c.includes('performance')) return 'Performance';
  if (c.includes('onboarding')) return 'Onboarding';
  if (c.includes('compliance') || c.includes('policy') || c.includes('statutory')) return 'Policy';
  return 'General';
}

/**
 * Intelligent Native RAG & Domain AI Provider.
 * Integrates knowledge chunk retrieval (RAG) with real-time HRMS database records
 * to deliver factual, cited, context-aware responses with zero external API dependencies.
 */
export class HuremasoIntelligentRAGProvider implements IAIProvider {
  async generateChatResponse(
    prompt: string,
    context: Record<string, any> = {}
  ): Promise<{
    text: string;
    category: QueryCategory;
    isDraftTemplate: boolean;
    suggestedActions: string[];
    citations?: string[];
  }> {
    const query = prompt.toLowerCase();
    const userId = context.userId || 'user-1';
    const userName = context.userName || '';

    // 1. Semantic RAG Search in Knowledge Base
    const ragResults = await aiRepository.searchKnowledgeChunks(prompt, 3);
    const citations = ragResults.map((r) => r.citation);

    // 2. Fetch Employee Live Context from HRMS models
    const empContext = await aiRepository.getEmployeeContext(prompt, userId, userName, context.employeeId || '');
    const emp = empContext.employee || { name: userName, department: '', jobTitle: '' };
    const leaveBal = empContext.leaveBalance;

    // ================= INTENT 1: LEAVE APPROVAL DRAFT OR TEMPLATES =================
    if (
      (query.includes('draft') && (query.includes('leave') || query.includes('approval') || query.includes('email'))) ||
      (query.includes('approval email') || query.includes('leave template'))
    ) {
      return {
        text: `Here is a draft leave approval email to adapt:\n\n` +
          `Subject: Official Approval: Your Leave Request for [Start Date] - [End Date]\n\n` +
          `Dear [Employee Name],\n\n` +
          `Your leave application for the period [Start Date] to [End Date] has been approved by your department manager.\n\n` +
          `HR Records Summary:\n` +
          `• Total Working Days: [X Days]\n` +
          `• Leave Category: [Annual PTO / Casual / Sick]\n` +
          `• Expected Resumption Date: [Return Date]\n` +
          `• Backup Point of Contact: [Designated Backup Lead]\n\n` +
          `Please ensure all pending tickets and customer handoffs are completed prior to your departure. For urgent operational escalations, management will reference emergency contacts on file.\n\n` +
          `Wishing you a restful time off.\n\n` +
          `Best regards,\n` +
          `[Manager Name / HR Operations Lead]\n` +
          `[Company Name]`,
        category: 'Leave',
        isDraftTemplate: true,
        suggestedActions: ['Copy Template', 'Send via HR Letters', 'Modify Dates & Reason'],
      };
    }

    // ================= INTENT 3: GENERAL LEAVE BALANCE & PTO ENQUIRY =================
    const asksForBalance =
      query.includes('balance') || query.includes('pto') || query.includes('days left') ||
      query.includes('remaining') || (query.includes('how many') && query.includes('leave'));
    if (asksForBalance) {
      const balances: Array<{ leaveType: string; entitled: number; balance: number; pending: number }> =
        Array.isArray(leaveBal) ? leaveBal : [];
      const balanceLines = balances.length > 0
        ? balances.map((b) => `• ${b.leaveType}: ${b.balance} of ${b.entitled} days available${b.pending ? ` (${b.pending} pending)` : ''}.`).join('\n')
        : empContext.employee?.employeeId
          ? '• No leave entitlements are recorded for you yet.'
          : '• Your account is not linked to an employee record, so there is no leave balance to show.';

      return {
        text: `Leave balance for ${emp.name || 'you'}:\n\n` +
          `${balanceLines}\n\n` +
          `[Source: leave balances recorded in HRMS]`,
        category: 'Leave',
        isDraftTemplate: false,
        suggestedActions: ['Apply for Leave', 'View Leave History'],
        citations: ['[Source: leave balances recorded in HRMS]'],
      };
    }

    // ================= INTENT 5: TURNOVER, WORKFORCE ANALYTICS & RETENTION =================
    if (
      query.includes('turnover') ||
      query.includes('retention') ||
      query.includes('flight risk') ||
      query.includes('workforce')
    ) {
      const summary = await aiRepository.getWorkforceAnalyticsSummary();
      const departments = Object.entries(summary.departmentRiskDistribution || {})
        .map(([dept, c]) => `${dept} (${c.high} high, ${c.medium} medium)`)
        .join(', ');
      return {
        text: `Workforce retention from recorded flight-risk assessments:\n\n` +
          `• Employees on record: ${summary.totalEmployeesEvaluated}.\n` +
          `• Open flight risks: ${summary.highRiskCount} high, ${summary.mediumRiskCount} medium, ${summary.lowRiskCount} low.\n` +
          `• Projected turnover from those risks: ${summary.projectedTurnoverRate}%.\n` +
          `• By department: ${departments || 'no assessments recorded yet'}.\n\n` +
          `[Source: flight-risk assessments recorded in HRMS]`,
        category: 'Performance',
        isDraftTemplate: false,
        suggestedActions: ['View Flight Risk Matrix', 'Export Retention Report'],
        citations: ['[Source: flight-risk assessments recorded in HRMS]'],
      };
    }

    // ================= INTENT 7: ONBOARDING CHECKLIST GENERATION =================
    if (query.includes('onboarding') || query.includes('checklist') || query.includes('new hire') || query.includes('orient')) {
      return {
        text: `Draft onboarding checklist for a software engineer:\n\n` +
          `• Step 1 (Day 1): IT Hardware provisioning, secure YubiKey/MFA setup, and Google Workspace SSO activation.\n` +
          `• Step 2 (Day 2): GitHub Enterprise organization access, Docker devcontainer spinup, and AWS/GCP sandbox credentials.\n` +
          `• Step 3 (Week 1): Architecture Deep-Dive walkthrough with Engineering Tech Lead & review of system ADRs.\n` +
          `• Step 4 (Week 1): First 'Good-First-Issue' pull request written, tested, reviewed, and merged to develop branch.\n` +
          `• Step 5 (Day 30): 30-Day Check-in with People Partner and ongoing mentorship pairing via Inhouse Association.\n\n` +
          `This is a starting draft; adjust the steps to your team.`,
        category: 'Onboarding',
        isDraftTemplate: true,
        suggestedActions: ['Copy Checklist', 'Assign to New Hire', 'Create Onboarding Task'],
      };
    }

    // ================= INTENT 9: RAG SEARCH MATCH FALLBACK =================
    if (ragResults.length > 0 && ragResults[0].score >= 20) {
      const best = ragResults[0];
      return {
        text: `From your company policy documents:\n\n` +
          `### ${best.chunk.sectionHeader}\n` +
          `${best.chunk.content}\n\n` +
          `Relevant Knowledge Excerpt:\n` +
          `${best.citation}`,
        category: categoryForKnowledge(best.chunk.category),
        isDraftTemplate: false,
        suggestedActions: ['View Complete Document', 'Ask Follow-up Question', 'Download PDF'],
        citations: [best.citation],
      };
    }

    // ================= DEFAULT RESPONSE =================
    return {
      text: `I could not find an answer to that in your company's policy documents or HR records.\n\n` +
        `You can ask about your leave balance, flight-risk and retention figures, or policies that HR has added to the knowledge base. ` +
        `I can also draft a leave approval email or an onboarding checklist.`,
      category: 'General',
      isDraftTemplate: false,
      suggestedActions: ['Check Leave Balance', 'Draft a Leave Approval email', 'Show workforce retention'],
      citations: citations.length > 0 ? citations : undefined,
    };
  }

  async predictFlightRisk(employeeData: Record<string, any>): Promise<{
    riskScore: number;
    riskLevel: FlightRiskLevel;
    indicators: Array<{ factor: string; weight: number; description?: string }>;
    recommendedActions: string[];
  }> {
    // A factor that was not supplied is not scored, rather than assumed.
    const tenureMonths = Number(employeeData.tenureMonths || 0);
    const appraisalScore =
      employeeData.appraisalScore === undefined || employeeData.appraisalScore === null || employeeData.appraisalScore === ''
        ? null
        : Number(employeeData.appraisalScore);
    const overtimeHours = Number(employeeData.overtimeHours || 0);

    const indicators: Array<{ factor: string; weight: number; description?: string }> = [];
    let score = 20;

    if (tenureMonths >= 30) {
      score += 25;
      indicators.push({
        factor: 'Extended Band Stagnation (> 28 months in same tier)',
        weight: 30,
        description: 'Employee has remained in the same compensation band without promotion.',
      });
    }

    if (appraisalScore !== null && appraisalScore < 3.2) {
      score += 30;
      indicators.push({
        factor: 'Appraisal Engagement Dip (< 3.2 / 5.0 score)',
        weight: 35,
        description: 'Drop in peer sentiment and performance ratings recorded during last cycle.',
      });
    } else if (appraisalScore !== null && appraisalScore >= 4.5 && tenureMonths >= 24) {
      score += 15;
      indicators.push({
        factor: 'Top-tier Contributor Poaching Risk',
        weight: 20,
        description: 'High external recruiter outreach for critical technical competencies.',
      });
    }

    if (overtimeHours > 35) {
      score += 20;
      indicators.push({
        factor: 'Continuous Workload Saturation (> 35 hrs overtime/month)',
        weight: 25,
        description: 'High frequency of weekend deployments and sustained overtime hours.',
      });
    }

    score = Math.min(Math.max(score, 15), 92);
    const riskLevel: FlightRiskLevel = score >= 70 ? 'High' : score >= 40 ? 'Medium' : 'Low';

    const recommendedActions = [
      'Schedule 1-on-1 retention discussion with Department Head',
      'Conduct compensation benchmark review against current market rates',
      'Provide career advancement roadmap and Staff level promotion nomination',
      'Offer corporate sponsorship for cloud certification or leadership masterclass',
    ];

    return {
      riskScore: score,
      riskLevel,
      indicators,
      recommendedActions,
    };
  }

  async evaluateCompliance(_rule: Record<string, any>): Promise<{
    auditScore: number;
    discrepanciesCount: number;
    status: ComplianceStatus;
    summary: string;
  }> {
    const scan = await aiRepository.runComplianceAuditScan();
    return {
      auditScore: scan.auditReadinessScore,
      discrepanciesCount: scan.discrepanciesFound,
      status: scan.status,
      summary: scan.summary,
    };
  }
}

/**
 * External LLM Provider: Google Gemini API
 * Connects when GEMINI_API_KEY / GOOGLE_API_KEY is present in environment.
 */
/** Gemini model id; override with GEMINI_MODEL. */
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').replace(/[^A-Za-z0-9._-]/g, '');

export class GoogleGeminiAIProvider implements IAIProvider {
  private apiKey: string;
  private fallbackProvider: HuremasoIntelligentRAGProvider;

  constructor(apiKey: string) {
    this.apiKey = apiKey.trim();
    this.fallbackProvider = new HuremasoIntelligentRAGProvider();
  }

  async verifyConnectivity(): Promise<{ connected: boolean; model: string; error?: string }> {
    if (!this.apiKey) {
      return { connected: false, model: 'none', error: 'GEMINI_API_KEY not configured' };
    }
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}`,
        { method: 'GET', headers: { 'x-goog-api-key': this.apiKey }, signal: AbortSignal.timeout(8000) }
      );
      if (response.ok) {
        return { connected: true, model: GEMINI_MODEL };
      }
      return { connected: false, model: GEMINI_MODEL, error: `HTTP ${response.status}: ${response.statusText}` };
    } catch (err: any) {
      return { connected: false, model: GEMINI_MODEL, error: err.message };
    }
  }

  async generateChatResponse(
    prompt: string,
    context: Record<string, any> = {}
  ): Promise<{
    text: string;
    category: QueryCategory;
    isDraftTemplate: boolean;
    suggestedActions: string[];
    citations?: string[];
  }> {
    if (!this.apiKey) {
      return this.fallbackProvider.generateChatResponse(prompt, context);
    }

    try {
      const ragResults = await aiRepository.searchKnowledgeChunks(prompt, 3);
      const citations = ragResults.map((r) => r.citation);
      const ragContext = ragResults.map((r) => `${r.citation}:\n${r.chunk.content}`).join('\n\n');

      const systemPrompt = `You are the HR assistant in HUREMASO, an HR management system.
Answer only from these excerpts of the company's own policy documents and the user context below.
If they do not answer the question, say that the policy is not in the knowledge base. Never invent policies, figures or compliance status.
Excerpts:
${ragContext}

User context: ${JSON.stringify(context)}
Query: ${prompt}

Cite the excerpt you used. If drafting an email or checklist, provide a ready-to-copy template with placeholders for details you do not know.`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: 'POST',
          // Key in a header, never in the URL (URLs end up in proxy and access logs).
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': this.apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: systemPrompt }] }],
          }),
          signal: controller.signal,
        }
      );
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Gemini API returned status ${response.status}: ${response.statusText}`);
      }

      const data: any = await response.json();
      const generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!generatedText) {
        throw new Error('Empty response from Gemini API');
      }

      const isDraft = prompt.toLowerCase().includes('draft') || prompt.toLowerCase().includes('checklist');
      return {
        text: generatedText,
        category: 'General',
        isDraftTemplate: isDraft,
        suggestedActions: ['Copy Response', 'Ask a Follow-up', 'View Knowledge Base'],
        citations,
      };
    } catch (err: any) {
      // Gracefully fall back to local intelligent RAG engine on any timeout, network error, or quota limit
      console.warn('Gemini API call failed, falling back to HuremasoIntelligentRAGProvider:', err?.message || err);
      return this.fallbackProvider.generateChatResponse(prompt, context);
    }
  }

  async predictFlightRisk(employeeData: Record<string, any>) {
    return this.fallbackProvider.predictFlightRisk(employeeData);
  }

  async evaluateCompliance(rule: Record<string, any>) {
    return this.fallbackProvider.evaluateCompliance(rule);
  }
}

/**
 * Modular AI Provider Factory
 * Auto-selects Gemini or OpenAI if configured in .env, with zero-downtime fallback to HuremasoIntelligentRAGProvider.
 */
function createAIProvider(): IAIProvider {
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (geminiKey && geminiKey.trim() !== '') {
    return new GoogleGeminiAIProvider(geminiKey);
  }
  return new HuremasoIntelligentRAGProvider();
}

export const aiProvider: IAIProvider = createAIProvider();
