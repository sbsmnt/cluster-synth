import { useEffect, useRef } from "react";

/** The output waveform, held still on a rising zero crossing. */
export function Scope({ audio }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current, pen = canvas.getContext("2d"), wave = new Float32Array(4096);
    const style = getComputedStyle(canvas); // stays current when the tint changes
    let frame;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const w = canvas.clientWidth, h = canvas.clientHeight, ratio = devicePixelRatio;
      const width = Math.round(w * ratio), height = Math.round(h * ratio);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      pen.clearRect(0, 0, w, h);
      audio.analyser?.getFloatTimeDomainData(wave);
      let from = 1;
      while (from < 2048 && !(wave[from - 1] < 0 && wave[from] >= 0)) from++;
      if (from === 2048) from = 0;
      pen.beginPath();
      for (let x = 0; x <= w; x++) pen.lineTo(x, h / 2 - wave[from + Math.floor((x / w) * 2047)] * h * 1.2);
      pen.strokeStyle = style.color;
      pen.lineWidth = 1.5;
      pen.stroke();
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [audio]);
  return <canvas ref={ref} className="scope" aria-hidden="true" />;
}
