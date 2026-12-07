import { useState } from "react";
import { generateImage, queryImage } from "../api/image";
import { wakeServer } from "../api/health";

// Image questions and generation keep nothing on the server, so they create no
// session: visiting them never leaves an empty "New chat" in the history.

export function useImageQuery() {
  const [answer, setAnswer] = useState("");
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const analyse = async (file, prompt) => {
    setLoading(true); setError(null); setAnswer(""); setModel(null);
    try {
      await wakeServer();
      const result = await queryImage(file, prompt);
      setAnswer(result.answer);
      setModel(result.model || null);
    } catch (e) { setError(e); }
    finally { setLoading(false); }
  };

  return { answer, model, loading, error, analyse, reset: () => { setAnswer(""); setModel(null); setError(null); } };
}

export function useImageGenerate() {
  const [imageB64, setImageB64] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const generate = async (prompt) => {
    setLoading(true); setError(null);
    try {
      await wakeServer();
      setImageB64(await generateImage(prompt));
    } catch (e) { setError(e); }
    finally { setLoading(false); }
  };

  return { imageB64, loading, error, generate, reset: () => setImageB64(null) };
}
