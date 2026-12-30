export const LARGEST: number;
export const MOST: number;
export function handle(req: Request, id: string | undefined, store: { get(id: string, o: object): Promise<ArrayBuffer | null>; getMetadata(id: string): Promise<object | null>; set(id: string, body: ArrayBuffer): Promise<unknown>; delete(id: string): Promise<void>; list(): Promise<{ blobs: unknown[] }> }): Promise<Response>;
