// Web Speech API による召喚口上読み上げユーティリティ（外部API不要）

const TTS_KEY = 'socratesla_tts_enabled';

class TtsManager {
  private enabled: boolean;

  constructor() {
    this.enabled = localStorage.getItem(TTS_KEY) === 'true';
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  setEnabled(val: boolean) {
    this.enabled = val;
    localStorage.setItem(TTS_KEY, String(val));
    if (!val && this.isSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  speak(text: string, force = false) {
    if ((!this.enabled && !force) || !this.isSupported() || !text.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ja-JP';
      utter.rate = 1.08;
      utter.pitch = 1.02;
      utter.volume = 0.85;
      const voices = window.speechSynthesis.getVoices();
      const jaVoice = voices.find(v => v.lang.startsWith('ja'));
      if (jaVoice) utter.voice = jaVoice;
      window.speechSynthesis.speak(utter);
    } catch {
      // ブラウザ制限時は静かに無視
    }
  }
}

export const ttsManager = new TtsManager();
