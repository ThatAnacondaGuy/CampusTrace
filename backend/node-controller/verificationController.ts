/**
 * Asks the local AI service to describe photos, to help security staff search.
 * It must not decide claims: in testing it approved every false claim it was given.
 */
export class VerificationController {
  private readonly vlvServiceUrl: string;

  constructor() {
    // URL of the internal Python FastAPI microservice (Use 127.0.0.1 to avoid Windows IPv6 localhost bugs)
    this.vlvServiceUrl = process.env.VLV_SERVICE_URL || 'http://127.0.0.1:8000';
  }

  /**
   * Pings python backend to extract tags on initial POST /found
   */
  public async processTagExtraction(imagePath: string): Promise<string[]> {
    try {
      const vlvResponse = await fetch(`${this.vlvServiceUrl}/api/v1/extract-found-tags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_path: imagePath })
      });

      if (!vlvResponse.ok) {
        throw new Error('Ext tag failure');
      }

      const data = await vlvResponse.json() as { tags: string[] };
      return data.tags || ['AWAITING_AI'];
    } catch (e) {
      console.error("[Controller] AI Extraction failed, using fallback tag.");
      return ['MANUAL_ENTRY'];
    }
  }
}
