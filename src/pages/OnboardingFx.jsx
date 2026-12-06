// Kurulum sihirbazının efekt katmanı: tek canvas. Sürekli yükselen korlar + istenince patlama (kıvılcım / konfeti).
// burst(x, y, { count, spread, colors, gravity, speed, shapes }) dışarıya ref ile açılır. "Hareketi azalt" ayarında çizmez.
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

const EMBER = ["#d9ff3d", "#f2efe6", "#ff4a1c", "#f2efe6"];

const Fx = forwardRef(function Fx(_props, ref) {
	const canvas = useRef(null);
	const parts = useRef([]);
	const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

	useImperativeHandle(ref, () => ({
		burst(x, y, { count = 40, speed = 9, gravity = 0.22, colors = EMBER, life = 70, shapes = false, spread = Math.PI * 2, angle = -Math.PI / 2 } = {}) {
			if (reduced) return;
			for (let i = 0; i < count; i++) {
				const a = angle + (Math.random() - 0.5) * spread;
				const v = speed * (0.35 + Math.random() * 0.9);
				parts.current.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: gravity, life: life * (0.6 + Math.random() * 0.7), age: 0, size: shapes ? 5 + Math.random() * 6 : 1.5 + Math.random() * 2.5, color: colors[(Math.random() * colors.length) | 0], rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4, shape: shapes ? (Math.random() < 0.5 ? "rect" : "tri") : "dot", drag: shapes ? 0.985 : 0.97 });
			}
		},
	}));

	useEffect(() => {
		if (reduced) return;
		const c = canvas.current, ctx = c.getContext("2d");
		let raf, w = 0, h = 0, last = performance.now();
		const embers = [];
		const resize = () => {
			const dpr = Math.min(2, window.devicePixelRatio || 1);
			w = c.clientWidth; h = c.clientHeight;
			c.width = w * dpr; c.height = h * dpr;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};
		resize();
		window.addEventListener("resize", resize);
		const spawn = (anywhere) => embers.push({ x: Math.random() * w, y: anywhere ? Math.random() * h : h + 10, vy: -(0.25 + Math.random() * 0.9), vx: (Math.random() - 0.5) * 0.3, r: 0.6 + Math.random() * 1.8, a: 0.15 + Math.random() * 0.55, color: EMBER[(Math.random() * EMBER.length) | 0], tw: Math.random() * 6.28 });
		for (let i = 0; i < 70; i++) spawn(true);
		const tick = (now) => {
			const dt = Math.min(2.5, (now - last) / 16.7);
			last = now;
			ctx.clearRect(0, 0, w, h);
			ctx.globalCompositeOperation = "source-over";
			for (const e of embers) {
				e.y += e.vy * dt; e.x += (e.vx + Math.sin(now / 900 + e.tw) * 0.18) * dt;
				if (e.y < -10) { e.y = h + 10; e.x = Math.random() * w; }
				ctx.globalAlpha = e.a * (0.6 + 0.4 * Math.sin(now / 400 + e.tw));
				ctx.fillStyle = e.color;
				ctx.fillRect(e.x, e.y, e.r * 1.8, e.r * 1.8); // köşeli toz: yuvarlak ışıltı değil
			}
			const list = parts.current;
			for (let i = list.length - 1; i >= 0; i--) {
				const p = list[i];
				p.age += dt;
				if (p.age > p.life) { list.splice(i, 1); continue; }
				p.vx *= Math.pow(p.drag, dt); p.vy = p.vy * Math.pow(p.drag, dt) + p.g * dt;
				p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
				const k = 1 - p.age / p.life;
				ctx.globalAlpha = Math.min(1, k * 1.6);
				ctx.fillStyle = p.color;
				if (p.shape === "dot") {
					ctx.globalCompositeOperation = "lighter";
					ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + k * 0.5), 0, 6.28); ctx.fill();
				} else {
					ctx.globalCompositeOperation = "source-over";
					ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.age / 5 + p.rot));
					if (p.shape === "rect") ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
					else { ctx.beginPath(); ctx.moveTo(0, -p.size / 2); ctx.lineTo(p.size / 2, p.size / 2); ctx.lineTo(-p.size / 2, p.size / 2); ctx.fill(); }
					ctx.restore();
				}
			}
			ctx.globalAlpha = 1;
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener("resize", resize);
		};
	}, [reduced]);

	return <canvas ref={canvas} className="ob-fx" />;
});

export default Fx;
