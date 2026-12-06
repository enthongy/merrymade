import { useCallback, useEffect, useRef, useState } from 'react';
import { TRACKS, noteHz } from '../constants/music.js';

// 8-bit style Web Audio player for public-domain carols.
// - Square-wave lead + soft triangle bass an octave down (retro chiptune).
// - Schedules notes ~1 bar ahead with a slow timer (cheap on mobile).
// - Pauses when the tab is hidden; shuffle avoids repeating a track.
// - OFF by default; choice persisted in localStorage (browsers block autoplay).
const VOLUME_KEY = 'mm-music-volume';

export default function MusicPlayer() {
  const [on, setOn] = useState(() => localStorage.getItem('mm-music') === 'on');
  const [volume, setVolume] = useState(() => Number(localStorage.getItem(VOLUME_KEY) ?? 0.5));
  const [trackName, setTrackName] = useState(null);

  const ctxRef = useRef(null);
  const gainRef = useRef(null);
  const timerRef = useRef(null);
  const queueRef = useRef([]); // scheduled oscillator stop times not yet played
  const stateRef = useRef({
    trackIndex: -1,
    noteIndex: 0,
    nextTime: 0, // seconds (AudioContext time)
    playing: false,
    hiddenPaused: false,
  });

  // --- audio setup (lazy, on first enable) ---
  const ensureCtx = useCallback(() => {
    if (!ctxRef.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctxRef.current = new AC();
      const gain = ctxRef.current.createGain();
      gain.gain.value = volume;
      gain.connect(ctxRef.current.destination);
      gainRef.current = gain;
    }
    if (ctxRef.current.state === 'suspended') ctxRef.current.resume();
    return ctxRef.current;
  }, [volume]);

  // --- scheduling: enqueue notes starting at state.nextTime ---
  const schedule = useCallback(() => {
    const ctx = ctxRef.current;
    const st = stateRef.current;
    if (!ctx || !st.playing) return;
    const track = TRACKS[st.trackIndex];
    const secPerBeat = 60 / track.bpm;
    // Keep ~4s of music queued.
    while (st.nextTime < ctx.currentTime + 4) {
      const [note, beats] = track.notes[st.noteIndex];
      const dur = beats * secPerBeat;
      if (note !== 'REST') {
        playNote(ctx, gainRef.current, noteHz(note), st.nextTime, dur);
      }
      st.nextTime += dur;
      st.noteIndex = (st.noteIndex + 1) % track.notes.length;
      if (st.noteIndex === 0) {
        // Track finished -> shuffle to a different one.
        let next;
        do {
          next = Math.floor(Math.random() * TRACKS.length);
        } while (next === st.trackIndex && TRACKS.length > 1);
        st.trackIndex = next;
        setTrackName(TRACKS[next].name);
        // Small gap between tracks.
        st.nextTime += 0.8;
      }
    }
  }, []);

  // Slow timer: scheduling is cheap; 500ms keeps CPU low.
  useEffect(() => {
    if (!on) return undefined;
    schedule();
    timerRef.current = setInterval(schedule, 500);
    return () => clearInterval(timerRef.current);
  }, [on, schedule]);

  const playNote = (ctx, dest, freq, at, dur) => {
    if (!freq) return;
    const len = Math.max(dur - 0.02, 0.05);
    // Lead: square wave (classic 8-bit).
    const lead = ctx.createOscillator();
    lead.type = 'square';
    lead.frequency.value = freq;
    const leadGain = ctx.createGain();
    leadGain.gain.setValueAtTime(0.0001, at);
    leadGain.gain.exponentialRampToValueAtTime(0.55, at + 0.01);
    leadGain.gain.setValueAtTime(0.55, at + Math.max(len - 0.06, 0.01));
    leadGain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    lead.connect(leadGain).connect(dest);
    lead.start(at);
    lead.stop(at + len + 0.02);
    queueRef.current.push(lead);

    // Bass: triangle one octave down, quieter.
    const bass = ctx.createOscillator();
    bass.type = 'triangle';
    bass.frequency.value = freq / 2;
    const bassGain = ctx.createGain();
    bassGain.gain.setValueAtTime(0.0001, at);
    bassGain.gain.exponentialRampToValueAtTime(0.25, at + 0.01);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    bass.connect(bassGain).connect(dest);
    bass.start(at);
    bass.stop(at + len + 0.02);
    queueRef.current.push(bass);

    // Trim finished oscillators from the reference list.
    if (queueRef.current.length > 128) {
      const now = ctx.currentTime;
      queueRef.current = queueRef.current.filter((o) => {
        try { return o.context.currentTime > 0 && o.stopTime === undefined; } catch { return false; }
      });
      void now;
    }
  };

  // --- toggle ---
  function toggle() {
    if (on) {
      // Stop: kill timer, silence any pending scheduled notes.
      stateRef.current.playing = false;
      clearInterval(timerRef.current);
      for (const osc of queueRef.current) {
        try { osc.stop(ctxRef.current.currentTime); } catch { /* already stopped */ }
      }
      queueRef.current = [];
      setTrackName(null);
      setOn(false);
      localStorage.setItem('mm-music', 'off');
    } else {
      const ctx = ensureCtx();
      const st = stateRef.current;
      st.playing = true;
      if (st.trackIndex < 0) st.trackIndex = pickFirst();
      if (st.nextTime < ctx.currentTime) st.nextTime = ctx.currentTime + 0.1;
      setTrackName(TRACKS[st.trackIndex].name);
      setOn(true);
      localStorage.setItem('mm-music', 'on');
      schedule();
    }
  }

  // After a reload with music ON, the AudioContext cannot resume without a
  // user gesture; show a hint instead of a stalled "now playing" line.
  useEffect(() => {
    if (!on || trackName) return undefined;
    const unblock = () => {
      const ctx = ensureCtx();
      const st = stateRef.current;
      st.playing = true;
      if (st.trackIndex < 0) st.trackIndex = pickFirst();
      if (st.nextTime < ctx.currentTime) st.nextTime = ctx.currentTime + 0.1;
      setTrackName(TRACKS[st.trackIndex].name);
      schedule();
    };
    // Any first interaction (tap/click/keypress) starts the audio.
    const once = { once: true };
    document.addEventListener('pointerdown', unblock, once);
    document.addEventListener('keydown', unblock, once);
    return () => {
      document.removeEventListener('pointerdown', unblock);
      document.removeEventListener('keydown', unblock);
    };
  }, [on, trackName, ensureCtx, schedule]);

  function pickFirst() {
    return Math.floor(Math.random() * TRACKS.length);
  }

  // --- volume: 16 discrete steps (classic segmented bar) ---
  const STEPS = 16;
  const step = Math.round(volume * STEPS);
  function changeVolume(v) {
    setVolume(v);
    localStorage.setItem(VOLUME_KEY, String(v));
    if (gainRef.current) gainRef.current.gain.value = v;
  }
  function setStep(s) {
    changeVolume(Math.min(Math.max(s, 0), STEPS) / STEPS);
  }

  // --- pause when tab hidden ---
  useEffect(() => {
    const onVisibility = () => {
      const ctx = ctxRef.current;
      const st = stateRef.current;
      if (!ctx || !st.playing) return;
      if (document.hidden) {
        st.hiddenPaused = true;
        ctx.suspend();
      } else if (st.hiddenPaused) {
        st.hiddenPaused = false;
        ctx.resume();
        // Push the schedule horizon forward past the pause.
        if (st.nextTime < ctx.currentTime) st.nextTime = ctx.currentTime + 0.1;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  return (
    <div className="music">
      <button onClick={toggle} aria-pressed={on}>
        [ ♪ MUSIC: {on ? 'ON' : 'OFF'} ]
      </button>
      {on && (
        <>
          <div className="music-volume" role="group" aria-label="volume">
            <button
              className="music-step"
              onClick={() => setStep(step - 1)}
              aria-label="volume down"
              title="volume down"
            >
              &minus;
            </button>
            <button
              className="music-bar"
              onClick={() => setStep(step >= STEPS ? 0 : step + 1)}
              aria-label={`volume ${step} of ${STEPS}`}
              title={`${step}/${STEPS} — click to cycle`}
            >
              <span className="music-bar-text" aria-hidden="true">
                {'[ '}
                {Array.from({ length: STEPS }, (_, i) => (
                  <span key={i} className={i < step ? 'seg on' : 'seg off'}>
                    {i < step ? '■' : '□'}
                  </span>
                ))}
                {' ]'}
              </span>
            </button>
            <button
              className="music-step"
              onClick={() => setStep(step + 1)}
              aria-label="volume up"
              title="volume up"
            >
              +
            </button>
          </div>
          <span className="now-playing">♪ now playing: {trackName} (8-bit)</span>
        </>
      )}
    </div>
  );
}
