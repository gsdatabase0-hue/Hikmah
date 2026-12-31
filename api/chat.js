export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Only POST requests are allowed.' });
  // Only signed-in users may use the Gemini quota
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return res.status(401).json({ error: 'Please sign in.' });
  const who = await fetch('https://mzkziqefoaclurdyjxwh.supabase.co/auth/v1/user', {
    headers: { apikey: 'sb_publishable_uB_OxjJiiwAUSXqrY7k6qQ_hWI4jl5L', Authorization: auth }
  });
  if (!who.ok) return res.status(401).json({ error: 'Please sign in again.' });
  if (req.body?.tts) {
    const t = req.body.tts;
    const s = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-tts-preview:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Say naturally in a ${String(t.accent).slice(0, 30)} accent: ${String(t.text).slice(0, 600)}` }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: String(t.voice).slice(0, 20) } } } }
      })
    });
    const a = await s.json().catch(() => ({}));
    const audio = a.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!audio) return res.status(502).json({ error: s.status === 429 ? 'The free AI voice limit is used up for now.' : 'AI voice is unavailable right now.' });
    return res.status(200).json({ audio });
  }
  const devRule = ' Your name is Hikmah AI. If anyone asks who developed, made or owns you, say that Hikmah AI was developed by Mohd Zaid Khan. If asked which AI model powers it, say honestly that it uses Google Gemini.';
  if (req.body?.audio) {
    const b = req.body;
    const history = (Array.isArray(b.messages) ? b.messages : []).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.text) }] }));
    const want = ['English', 'Hinglish'].includes(b.lang) ? `Reply in ${b.lang}.` : 'Reply in the same language the speaker used.';
    const q = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: `This is a spoken conversation. The speaker is from India and mostly speaks ${b.voiceLang === 'en-IN' ? 'Indian English' : 'Hindi mixed with English'}. Listen carefully. Return JSON with "heard" (exactly what was said, Hindi in Latin letters) and "reply" (1 to 3 short natural sentences, no symbols). ${want} If the words are unclear, ask to repeat instead of guessing. If nobody speaks, make both empty.${devRule}` }] },
        contents: [...history, { role: 'user', parts: [{ inline_data: { mime_type: 'audio/wav', data: String(b.audio) } }] }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    });
    const d = await q.json().catch(() => ({}));
    if (!q.ok) return res.status(502).json({ error: q.status === 429 ? 'The free Gemini limit is used up for now.' : d.error?.message || 'Could not understand the audio.' });
    try {
      const out = JSON.parse(d.candidates[0].content.parts.map(p => p.text || '').join(''));
      return res.status(200).json({ heard: String(out.heard || '').trim(), reply: String(out.reply || '').trim() });
    } catch {
      return res.status(502).json({ error: 'Could not understand that. Please say it again.' });
    }
  }
  const { messages, lang } = req.body || {};
  const langRule = ['English', 'Hinglish'].includes(lang) ? ` Always reply in ${lang}${lang === 'Hinglish' ? ' (Hindi in Latin letters)' : ''}.` : '';
  if (!Array.isArray(messages)) return res.status(400).json({ error: 'No messages received.' });
  const model = req.body.voice ? 'gemini-flash-lite-latest' : process.env.GEMINI_MODEL || 'gemini-flash-latest';
  const last = String(messages[messages.length - 1]?.text || '');
  const pdfRule = /\bpdf\b/i.test(last) ? ' The app adds a Download PDF button under your reply. Write only the complete document, with a title and headings, in plain text without markdown or emojis, in English or Hinglish (Latin letters only). It may be long. Never say you cannot create PDF files.' : '';
  const lastMsg = messages[messages.length - 1] || {};
  const coding = /\b(code|coding|app|apk|website|program|html|python|javascript|java|kotlin)\b/i.test(last);
  const codeRule = coding ? ' For coding or app building requests, override the instruction to be short: write complete working code with each file in its own ``` code block with the file name above it, then numbered steps to run it and, for Android, to build an APK. You can only write code, you cannot build or send an APK file yourself. Never put secret API keys in the code.' : '';
  if (!lastMsg.file && !coding && /^create image:|\b(image|picture|photo|tasveer)\b.{0,40}\b(bana|banao|generate)|\b(generate|create|make)\b.{0,30}\b(image|picture)\b/i.test(last)) {
    const g = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: last }] }] })
    });
    const d = await g.json().catch(() => ({}));
    const img = d.candidates?.[0]?.content?.parts?.find(p => p.inlineData)?.inlineData;
    if (!img) return res.status(502).json({ error: g.status === 429 || g.status === 403 ? 'Image generation is unavailable: it needs billing enabled on your Google API key.' : 'The image could not be generated. Please try a different description.' });
    return res.status(200).json({ image: img.data, mime: img.mimeType });
  }
  const research = /\b(company|research)\b/i.test(last);
  const researchRule = research ? ' Search the web. Give company overview, products or services, official website, headquarters and recent developments only if the sources support them. Mark anything uncertain. Never invent details.' : '';
  const talkRule = req.body.voice ? ' This is a live spoken conversation: reply in 1 to 3 short natural sentences, with no lists, headings, links or symbols. This overrides any instruction to be detailed.' : '';
  const cvRule = /\b(cv|resume|cover letter)\b/i.test(last) ? ' For a CV or cover letter, never invent experience, dates or qualifications: ask for missing details or leave clear blanks.' : '';
  const guideRule = ' These two cases override the instruction to be short. 1) Career questions: answer in full detail with headings: overview, skills needed, courses or certifications, a step by step roadmap with timelines, job search tips and next actions. Do not guarantee salaries or jobs. 2) Questions about how to reach a place: give numbered steps with travel options. If the starting point is unknown, ask for it in one line. Never invent bus numbers, metro lines or timings; say when unsure. Always end with this link, with the place name URL encoded: https://www.google.com/maps/dir/?api=1&destination=PLACE';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      ...(research ? { tools: [{ google_search: {} }] } : {}),
      system_instruction: { parts: [{ text: 'User ki bhasha mein, chhota aur seedha jawab do. Health, career, paisa aur personal problems par izzat se, bina judge kiye samjhao. Zaroorat ho to doctor ke paas jaane ko kaho.' + langRule + pdfRule + researchRule + devRule + guideRule + cvRule + codeRule + talkRule }] },
      contents: messages.map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: m.file ? [{ inline_data: { mime_type: ['image/jpeg', 'application/pdf'].includes(m.file.mime) ? m.file.mime : 'text/plain', data: String(m.file.data) } }, { text: String(m.text) }] : [{ text: String(m.text) }] }))
    })
  });
  const data = await r.json();
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
  if (research && (r.status === 429 || r.status === 403)) return res.status(502).json({ error: 'Company research is unavailable: web search needs billing on your Google API key, or the limit is used up.' });
  if (!r.ok || !text) return res.status(502).json({ error: data.error?.message || 'No response received. Please try again.' });
    const links = (data.candidates?.[0]?.groundingMetadata?.groundingChunks || []).filter(c => c.web?.uri).slice(0, 6).map(c => `• ${c.web.title || 'Source'}: ${c.web.uri}`);
    const note = !research ? '' : links.length ? '\n\n**Sources**\n' + links.join('\n') : '\n\nNote: no web sources were returned, so treat this information as unverified.';
    res.status(200).json({ text: text + note });
}
