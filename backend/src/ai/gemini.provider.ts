import { GoogleGenAI, GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AiConfigService } from './ai.config';

@Injectable()
export class GeminiProvider {
  private cachedKey = '';
  private client: GoogleGenAI | null = null;

  constructor(private readonly aiConfig: AiConfigService) {}

  isConfigured(): boolean {
    return Boolean(this.aiConfig.getApiKey());
  }

  getClient(): GoogleGenAI {
    const apiKey = this.aiConfig.getApiKey();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        'GEMINI_API_KEY belum dikonfigurasi di backend/.env. Tambahkan API key Gemini Free Tier untuk mengaktifkan layanan AI.',
      );
    }

    if (!this.client || this.cachedKey !== apiKey) {
      this.client = new GoogleGenAI({ apiKey });
      this.cachedKey = apiKey;
    }

    return this.client;
  }

  async generateContent(
    params: Omit<GenerateContentParameters, 'model'> & { model?: string },
  ): Promise<GenerateContentResponse> {
    const client = this.getClient();
    const model = params.model?.trim() || this.aiConfig.getModel();
    const timeoutMs = this.aiConfig.getTimeoutMs();

    const abortSignal = params.config?.abortSignal ?? AbortSignal.timeout(timeoutMs);

    return client.models.generateContent({
      ...params,
      model,
      config: {
        ...params.config,
        abortSignal,
      },
    });
  }
}
