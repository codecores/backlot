// Bildirim sesleri: dosya yok, Web Audio ile üretilir. İki olay kulakla ayırt edilsin diye tınıları farklıdır:
// satış = parlak iki çan vuruşu (kasa "ka-çing"), oyuncu zirvesi = yumuşak kare dalgayla yükselen dört nota.
let ctx = null;
function audio() {
	ctx ||= new AudioContext();
	if (ctx.state === "suspended") ctx.resume();
	return ctx;
}

function tone(ac, out, { freq, at, dur, type = "sine", gain = 0.2, attack = 0.004 }) {
	const o = ac.createOscillator(), g = ac.createGain();
	o.type = type;
	o.frequency.value = freq;
	g.gain.setValueAtTime(0.0001, at);
	g.gain.exponentialRampToValueAtTime(gain, at + attack);
	g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
	o.connect(g).connect(out);
	o.start(at);
	o.stop(at + dur + 0.05);
}

const SOUNDS = {
	sale(ac, out, t) {
		// Kısa metalik tık + iki çan (temel + üst sesler)
		const n = ac.createBufferSource(), buf = ac.createBuffer(1, ac.sampleRate * 0.03, ac.sampleRate);
		const d = buf.getChannelData(0);
		for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
		n.buffer = buf;
		const hp = ac.createBiquadFilter(), ng = ac.createGain();
		hp.type = "highpass";
		hp.frequency.value = 5000;
		ng.gain.value = 0.18;
		n.connect(hp).connect(ng).connect(out);
		n.start(t);
		for (const [freq, at] of [[1318.5, 0.02], [1975.5, 0.13]]) {
			tone(ac, out, { freq, at: t + at, dur: 0.7, gain: 0.22 });
			tone(ac, out, { freq: freq * 2.01, at: t + at, dur: 0.35, gain: 0.07 });
			tone(ac, out, { freq: freq * 3.02, at: t + at, dur: 0.18, type: "triangle", gain: 0.04 });
		}
	},
	peak(ac, out, t) {
		const lp = ac.createBiquadFilter();
		lp.type = "lowpass";
		lp.frequency.value = 2200;
		lp.connect(out);
		[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
			const last = i === 3;
			tone(ac, lp, { freq, at: t + i * 0.1, dur: last ? 0.55 : 0.16, type: "square", gain: 0.09, attack: 0.01 });
			tone(ac, lp, { freq: freq / 2, at: t + i * 0.1, dur: last ? 0.5 : 0.14, type: "triangle", gain: 0.1, attack: 0.01 });
		});
	},
};

export function play(kind) {
	try {
		const ac = audio();
		const out = ac.createGain();
		out.gain.value = 0.9;
		out.connect(ac.destination);
		SOUNDS[kind]?.(ac, out, ac.currentTime + 0.03);
		return true;
	} catch {
		return false;
	}
}
