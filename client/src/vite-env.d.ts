declare module "@xkt/XKTModel.js" {
  export const XKTModel: new (...args: any[]) => any;
}

declare module "@xkt/parseIFCIntoXKTModel.js" {
  export const parseIFCIntoXKTModel: (params: Record<string, any>) => Promise<void>;
}

declare module "@xkt/writeXKTModelToArrayBuffer.js" {
  export const writeXKTModelToArrayBuffer: (
    xktModel: any,
    metaModelJSON?: string,
    stats?: Record<string, any>,
    options?: Record<string, any>,
  ) => ArrayBuffer;
}