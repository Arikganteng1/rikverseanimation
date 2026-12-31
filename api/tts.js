export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY belum diset di Vercel" });
  }

  const { text, voice = "narrator_calm" } = req.body || {};
  const cleanText = String(text || "").trim();
  if (!cleanText) {
    return res.status(400).json({ error: "Teks narasi kosong" });
  }

  const voiceMap = {
    narrator_calm: "Aoede",
    energetic: "Puck",
    deep: "Fenrir"
  };
  const voiceName = voiceMap[voice] || "Aoede";

  try {
    const endpoint =
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: `Bacakan narasi berikut dalam Bahasa Indonesia dengan jelas dan natural: ${cleanText}` }
            ]
          }
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName }
            }
          }
        }
      })
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || "Gagal generate TTS dari Gemini"
      });
    }

    const part = data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
    if (!part) {
      return res.status(502).json({ error: "Respons audio tidak ditemukan" });
    }

    const mimeType = part.inlineData.mimeType || "audio/wav";
    const audioBase64 = part.inlineData.data;

    return res.status(200).json({
      mimeType,
      audioBase64,
      dataUrl: `data:${mimeType};base64,${audioBase64}`
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Kesalahan server TTS" });
  }
}
