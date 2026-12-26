let count = 1260;

export default function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    count += 1;
    return res.status(200).json({ count });
  }

  if (req.method === 'GET') {
    return res.status(200).json({ count });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}
