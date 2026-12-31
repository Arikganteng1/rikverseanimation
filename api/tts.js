function pcmToWavBase64(pcmBase64, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const pcm = Buffer.from(pcmBase64, "base64");
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (PCM)
  header.writeUInt16LE(1, 20);  // AudioFormat (1 = PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]).toString("base64");
}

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
              { text: `Bacakan narasi berikut dalam Bahasa Indonesia dengan jelas, utuh, dan natural: ${cleanText}` }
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

    const rawMime = part.inlineData.mimeType || "audio/pcm";
    const isPcm = /pcm|l16/i.test(rawMime);

    // Ekstrak sample rate jika dikirim oleh API (default 24000)
    const rateMatch = rawMime.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;

    const audioBase64 = isPcm
      ? pcmToWavBase64(part.inlineData.data, sampleRate, 1, 16)
      : part.inlineData.data;
    const mimeType = isPcm ? "audio/wav" : rawMime;

    return res.status(200).json({
      mimeType,
      audioBase64,
      dataUrl: `data:${mimeType};base64,${audioBase64}`
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Kesalahan server TTS" });
  }
}
