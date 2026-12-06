// Arayüze açılan tek köprü: api çağrısı ve ana süreçten gelen olaylar. Anahtarlar buradan geçmez.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("backlot", {
	call: (name, args) => ipcRenderer.invoke("api", name, args),
	on: (callback) => {
		const handler = (_event, payload) => callback(payload);
		ipcRenderer.on("event", handler);
		return () => ipcRenderer.removeListener("event", handler);
	},
});
