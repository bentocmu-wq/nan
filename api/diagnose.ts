import { analyzePatientData, DiagnosisError } from '../lib/diagnose';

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

    const result = await analyzePatientData(body?.patientData);
    return res.status(200).json(result);
  } catch (error: unknown) {
    if (error instanceof DiagnosisError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('Unexpected error in /api/diagnose:', error);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์ ลองใหม่อีกครั้งนะจ๊ะ' });
  }
}
