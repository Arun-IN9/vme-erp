import { convertIfcToXkt } from "./ifc-to-xkt";

self.onmessage = async (e: MessageEvent) => {
  const { ifcBuffer } = e.data;
  try {
    const xktBuffer = await convertIfcToXkt(ifcBuffer, (msg) => {
      (self as any).postMessage({ type: 'progress', message: msg });
    });
    // Send success status with the converted array buffer as a transferable object
    (self as any).postMessage({ type: 'success', xktBuffer }, [xktBuffer]);
  } catch (err: any) {
    (self as any).postMessage({ type: 'error', error: err?.message || String(err) });
  }
};
