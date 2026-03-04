import { GoogleGenAI, Modality, ThinkingLevel, Type } from "@google/genai";

// Initialize with the default key for Flash models
const getAI = (apiKey?: string) => new GoogleGenAI({ apiKey: apiKey || process.env.GEMINI_API_KEY });

export const analyzeGeopoliticalQuery = async (query: string, base64Image?: string, apiKey?: string) => {
  const ai = getAI(apiKey);
  const parts: any[] = [{ text: query }];
  
  if (base64Image) {
    parts.push({
      inlineData: {
        data: base64Image.split(',')[1],
        mimeType: "image/png"
      }
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-3.1-pro-preview",
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
      systemInstruction: `You are a world-class senior political analyst and international relations strategist. 
      Analyze queries with Realpolitik principles. 
      Always provide three scenarios: (Most Likely, Optimistic, Worst Case).
      Focus on national interests, economic drivers, and military capabilities.
      Use a formal, objective, and rigorous tone.
      Structure: Executive Summary, Detailed Analysis (Causes, Implications, Forecasts), and Key Indicator to Watch.`,
    },
  });
  return response.text;
};

export const searchIntelligence = async (query: string, apiKey?: string) => {
  const ai = getAI(apiKey);
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: query,
    config: {
      tools: [{ googleSearch: {} }],
    },
  });
  return {
    text: response.text,
    sources: response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map(c => c.web?.uri).filter(Boolean) || []
  };
};

export const mapIntelligence = async (query: string, location?: { lat: number, lng: number }, apiKey?: string) => {
  const ai = getAI(apiKey);
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: query,
    config: {
      tools: [{ googleMaps: {} }],
      toolConfig: {
        retrievalConfig: {
          latLng: location ? { latitude: location.lat, longitude: location.lng } : undefined
        }
      }
    },
  });
  return {
    text: response.text,
    sources: response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map(c => c.maps?.uri).filter(Boolean) || []
  };
};

export const generateImage = async (prompt: string, size: "1K" | "2K" | "4K", aspectRatio: string, apiKey?: string) => {
  const ai = getAI(apiKey);
  const response = await ai.models.generateContent({
    model: 'gemini-3.1-flash-image-preview',
    contents: { parts: [{ text: prompt }] },
    config: {
      imageConfig: {
        aspectRatio: aspectRatio as any,
        imageSize: size as any
      }
    },
  });
  
  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }
  throw new Error("No image generated");
};

export const editImage = async (base64Image: string, prompt: string, apiKey?: string) => {
  const ai = getAI(apiKey);
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash-image',
    contents: {
      parts: [
        { inlineData: { data: base64Image.split(',')[1], mimeType: "image/png" } },
        { text: prompt }
      ]
    },
  });
  
  for (const part of response.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }
  throw new Error("No image generated");
};

export const generateVideo = async (prompt: string, aspectRatio: "16:9" | "9:16", apiKey: string) => {
  const ai = getAI(apiKey);
  let operation = await ai.models.generateVideos({
    model: 'veo-3.1-fast-generate-preview',
    prompt,
    config: {
      numberOfVideos: 1,
      resolution: '720p',
      aspectRatio
    }
  });

  while (!operation.done) {
    await new Promise(resolve => setTimeout(resolve, 10000));
    operation = await ai.operations.getVideosOperation({ operation: operation });
  }

  const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
  if (!downloadLink) throw new Error("Video generation failed");

  const response = await fetch(downloadLink, {
    method: 'GET',
    headers: { 'x-goog-api-key': apiKey },
  });
  const blob = await response.blob();
  return URL.createObjectURL(blob);
};

export const transcribeAudio = async (base64Audio: string, apiKey?: string) => {
  const ai = getAI(apiKey);
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: {
      parts: [
        { inlineData: { data: base64Audio, mimeType: "audio/wav" } },
        { text: "Transcribe this audio accurately." }
      ]
    }
  });
  return response.text;
};

export const generateSpeech = async (text: string, voice: string = "Kore", apiKey?: string) => {
  const ai = getAI(apiKey);
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: voice as any },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (base64Audio) {
    return `data:audio/wav;base64,${base64Audio}`;
  }
  throw new Error("Speech generation failed");
};
