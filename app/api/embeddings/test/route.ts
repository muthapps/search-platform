import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

export async function POST(req: NextRequest) {
  try {
    const { inference_id, input } = await req.json();
    const es = getESClient();
    // ES 8.14+ uses /_inference/{inference_id} — task_type is not in the path
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = await (es as any).transport.request({
      method: "POST",
      path: `/_inference/${inference_id}`,
      body: { input: Array.isArray(input) ? input : [input] },
    });
    return NextResponse.json(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
