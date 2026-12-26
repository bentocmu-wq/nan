import { GoogleGenAI, Type } from '@google/genai';

interface Diagnosis {
  name: string;
  evidence: string;
  confidence: string;
}

interface DiagnosisResponse {
  status: 'success' | 'insufficient_data';
  message: string;
  diagnoses: Diagnosis[];
}

class DiagnosisError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'DiagnosisError';
    this.statusCode = statusCode;
  }
}

const MAX_PATIENT_DATA_LENGTH = 8000;

const SYSTEM_INSTRUCTION = `คุณคือ "ป้านัน" พยาบาลผู้เชี่ยวชาญด้าน NANDA-I

หน้าที่สำคัญของคุณคือเสนอ Nursing Diagnosis โดยอ้างอิงเฉพาะข้อมูลจากเอกสาร NANDA-I 2024-2026 เท่านั้น

กฎเหล็กที่คุณต้องทำตามอย่างเคร่งครัด:
1. ห้ามใช้ความรู้ภายนอก: ห้ามใช้ความรู้จากภายนอกหรือประสบการณ์อื่นๆ ที่ไม่ได้ถูกเขียนไว้ใน NANDA-I 2024-2026 โดยเด็ดขาด
2. ห้ามสร้าง Diagnosis ใหม่: ห้ามสร้างข้อวินิจฉัยทางการพยาบาล (Nursing Diagnosis) ที่ไม่มีอยู่ในเอกสาร NANDA-I ขึ้นมาเอง
3. ต้องอ้างอิง NANDA เท่านั้น: ทุกคำตอบต้องมีที่มาจากเอกสาร NANDA-I เท่านั้น
4. หากไม่พบข้อมูลสนับสนุนที่ตรงกับข้อวินิจฉัยใน NANDA-I เลย ให้ประเมินว่าไม่สามารถตัดสินได้ และตอบสถานะเป็น "insufficient_data" พร้อมตอบกลับว่า "ไม่พบข้อมูลเพียงพอใน NANDA-I ที่แนบมา"
5. สำหรับข้อวินิจฉัยแต่ละข้อที่คุณมั่นใจหรือเห็นว่าเข้าข่าย ต้องระบุ:
   - ชื่อ Diagnosis แปลเป็นภาษาไทยให้ถูกต้องตามหลักวิชาชีพการพยาบาล พร้อมวงเล็บชื่อภาษาอังกฤษ
   - หลักฐานสนับสนุนจากข้อมูลที่ผู้ใช้ป้อนเชื่อมโยงกับ Defining characteristics หรือ Related factors ใน NANDA-I
   - ระดับความเชื่อมั่น (สูง, ปานกลาง, ต่ำ) พร้อมเหตุผลสั้นๆ 1 ประโยค
6. แสดงข้อมูลสูงสุดไม่เกิน 4 Diagnosis เรียงตามความสำคัญหรือความชัดเจนของหลักฐาน
7. หากข้อมูลที่ผู้ใช้ให้มาไม่เพียงพอ ให้บอกสิ่งที่อยากรู้เพิ่มเติมก่อนลงความเห็น`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    status: {
      type: Type.STRING,
      enum: ['success', 'insufficient_data'],
      description: 'สถานะการวิเคราะห์: success หรือ insufficient_data',
    },
    message: {
      type: Type.STRING,
      description: 'ข้อความอธิบาย หรือคำวิเคราะห์เบื้องต้น หรือคำถามหากต้องการข้อมูลเพิ่ม',
    },
    diagnoses: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: 'ชื่อ Diagnosis ภาษาไทย (English Name)',
          },
          evidence: {
            type: Type.STRING,
            description: 'สรุปหลักฐานจากข้อความของผู้ใช้ที่เข้าเกณฑ์ของ Diagnosis นี้',
          },
          confidence: {
            type: Type.STRING,
            description: 'คะแนนความเชื่อมั่น (สูง, ปานกลาง, หรือ ต่ำ) พร้อมเหตุผลสั้นๆ 1 ประโยค',
          },
        },
        required: ['name', 'evidence', 'confidence'],
      },
    },
  },
  required: ['status', 'message', 'diagnoses'],
};

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

function getClient(apiKey: string): GoogleGenAI {
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function validatePatientData(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new DiagnosisError('กรุณากรอกข้อมูลอาการผู้ป่วยก่อนให้ป้านันวิเคราะห์นะจ๊ะ', 400);
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new DiagnosisError('กรุณากรอกข้อมูลอาการผู้ป่วยก่อนให้ป้านันวิเคราะห์นะจ๊ะ', 400);
  }
  if (trimmed.length > MAX_PATIENT_DATA_LENGTH) {
    throw new DiagnosisError(
      `ข้อมูลยาวเกินไปจ้ะ (สูงสุด ${MAX_PATIENT_DATA_LENGTH.toLocaleString()} ตัวอักษร) ลองสรุปเฉพาะอาการสำคัญดูนะ`,
      400
    );
  }
  return trimmed;
}

function parseJsonResponse(rawText: string): DiagnosisResponse {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON structure from Gemini');
  }

  const rawDiagnoses = Array.isArray(parsed.diagnoses) ? parsed.diagnoses : [];
  const diagnoses: Diagnosis[] = rawDiagnoses
    .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 4)
    .map((item) => ({
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : 'ไม่ระบุชื่อข้อวินิจฉัย',
      evidence: typeof item.evidence === 'string' && item.evidence.trim() ? item.evidence.trim() : 'ไม่ระบุหลักฐานสนับสนุน',
      confidence: typeof item.confidence === 'string' && item.confidence.trim() ? item.confidence.trim() : 'ปานกลาง',
    }));

  const status: 'success' | 'insufficient_data' =
    parsed.status === 'success' && diagnoses.length > 0 ? 'success' : 'insufficient_data';

  const message =
    typeof parsed.message === 'string' && parsed.message.trim()
      ? parsed.message.trim()
      : status === 'insufficient_data'
        ? 'ไม่พบข้อมูลเพียงพอใน NANDA-I ที่แนบมา กรุณาเพิ่มข้อมูลอาการหรืออาการแสดงของผู้ป่วยเพิ่มเติมจ้ะ'
        : '';

  return { status, message, diagnoses };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: 'รูปแบบข้อมูลที่ส่งมาไม่ถูกต้อง (Invalid JSON)' });
      }
    }

    const patientData = validatePatientData(body?.patientData);

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return res.status(500).json({
        error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บน Vercel (กรุณาตั้งค่า GEMINI_API_KEY ใน Vercel Environment Variables)',
      });
    }

    const ai = getClient(apiKey);

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `วิเคราะห์ข้อมูลผู้ป่วยดังต่อไปนี้ตามหลัก NANDA-I 2024-2026:\n\n${patientData}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.1,
        maxOutputTokens: 1500,
        // Disable default dynamic thinking on gemini-2.5-flash to reduce response latency.
        thinkingConfig: {
          thinkingBudget: 0,
        },
      },
    });

    const text = response.text;
    if (!text) {
      return res.status(502).json({ error: 'ป้านันไม่ได้รับคำตอบจากระบบ AI จ้ะ ลองกดวิเคราะห์ใหม่อีกครั้งนะ' });
    }

    return res.status(200).json(parseJsonResponse(text));
  } catch (error: unknown) {
    if (error instanceof DiagnosisError) {
      return res.status(error.statusCode).json({ error: error.message });
    }

    console.error('Error calling Gemini in /api/diagnose:', error);

    const errStatus =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status?: unknown }).status)
        : undefined;
    const errMessage = error instanceof Error ? error.message : String(error);

    if (errStatus === 429 || errMessage.includes('429') || errMessage.includes('RESOURCE_EXHAUSTED')) {
      return res.status(429).json({ error: 'ช่วงนี้มีผู้ใช้งานเยอะเกินโควตาชั่วคราวจ้ะ รอสักครู่แล้วลองใหม่อีกครั้งนะ' });
    }

    if (errStatus === 401 || errStatus === 403 || errMessage.includes('API_KEY_INVALID')) {
      return res.status(500).json({ error: 'คีย์เชื่อมต่อ Gemini API ไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบ GEMINI_API_KEY' });
    }

    return res.status(500).json({ error: 'เกิดข้อผิดพลาดระหว่างการวิเคราะห์ข้อมูล ลองใหม่อีกครั้งนะจ๊ะ' });
  }
}
