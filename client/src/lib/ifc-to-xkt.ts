// Browser-based IFC → XKT conversion using @xeokit/xeokit-convert + web-ifc WASM.
// Runs entirely in the browser — no local server required. Works on PC, mobile, and hosted preview.

export async function convertIfcToXkt(
  ifcData: ArrayBuffer,
  onProgress?: (msg: string) => void,
): Promise<ArrayBuffer> {
  const [{ XKTModel }, { parseIFCIntoXKTModel }, { writeXKTModelToArrayBuffer }, WebIFC] = await Promise.all([
    import("@xkt/XKTModel.js"),
    import("@xkt/parseIFCIntoXKTModel.js"),
    import("@xkt/writeXKTModelToArrayBuffer.js"),
    import("web-ifc"),
  ]);

  const xktModel = new XKTModel();

  await parseIFCIntoXKTModel({
    WebIFC,
    data: ifcData,
    xktModel,
    autoNormals: true,
    // web-ifc.wasm is copied into /public/wasm/ at build time (see public/wasm/).
    wasmPath: "/wasm/",
    log: (msg: string) => {
      if (onProgress) onProgress(msg);
      // eslint-disable-next-line no-console
      console.log("[ifc→xkt]", msg);
    },
  });

  xktModel.finalize();
  const xktArrayBuffer = writeXKTModelToArrayBuffer(xktModel, "", {}, { zip: true });
  return xktArrayBuffer as ArrayBuffer;
}
