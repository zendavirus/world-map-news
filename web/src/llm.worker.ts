// Chạy WebLLM trong Web Worker để giao diện không bị khựng khi model đang sinh chữ.
import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg: MessageEvent) => handler.onmessage(msg);
