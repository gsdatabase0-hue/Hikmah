export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Only POST requests are allowed.' });
  // Only signed-in users may use the Gemini quota
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'Please sign in.' });
  const who = await fetch('https://mzkziqefoaclurdyjxwh.supabase.co/auth/v1/user', {
    headers: { apikey: 'sb_publishable_uB_OxjJiiwAUSXqrY7k6qQ_hWI4jl5L', Authorization: auth }
  });
  if (!who.ok) return res.status(401).json({ error: 'Please sign in again.' });
  const { messages, lang } = req.body || {};
  const langRule = ['English', 'Hinglish'].includes(lang) ? ` Always reply in ${lang}${lang === 'Hinglish' ? ' (Hindi in Latin letters)' : ''}.` : '';
  if (!Array.isArray(messages)) return res.status(400).json({ error: 'No messages received.' });
  const model = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  const last = String(messages[messages.length - 1]?.text || '');
  const pdfRule = /\bpdf\b/i.test(last) ? ' The app adds a Download PDF button under your reply. Write only the complete document, with a title and headings, in plain text without markdown or emojis, in English or Hinglish (Latin letters only). It may be long. Never say you cannot create PDF files.' : '';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: 'User ki bhasha mein, chhota aur seedha jawab do. Health, career, paisa aur personal problems par izzat se, bina judge kiye samjhao. Zaroorat ho to doctor ke paas jaane ko kaho.' + langRule + pdfRule }] },
      contents: messages.map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: m.file ? [{ inline_data: { mime_type: ['image/jpeg', 'application/pdf'].includes(m.file.mime) ? m.file.mime : 'text/plain', data: String(m.file.data) } }, { text: String(m.text) }] : [{ text: String(m.text) }] }))
    })
  });
  const data = await r.json();
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
  if (!r.ok || !text) return res.status(502).json({ error: data.error?.message || 'No response received. Please try again.' });
    res.status(200).json({ text: text.replace(/\*\*/g, '') });
}
