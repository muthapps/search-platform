import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

export async function GET() {
  try {
    const es = getESClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res = await (es as any).transport.request({ method: "GET", path: "/_inference" });
    // ES 8.11+ returns a flat array; older versions return { text_embedding: [...], ... }
    let endpoints: unknown[];
    if (Array.isArray(res)) {
      endpoints = res;
    } else {
      endpoints = Object.entries(res as Record<string, unknown>).flatMap(([taskType, items]) =>
        (items as unknown[]).map((item) => ({ ...(item as object), task_type: taskType }))
      );
    }
    return NextResponse.json(endpoints);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("404") || msg.includes("unknown")) return NextResponse.json([]);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { inference_id, task_type, service, service_settings, task_settings } = body;
    const es = getESClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (es as any).transport.request({
      method: "PUT",
      path: `/_inference/${task_type}/${inference_id}`,
      body: { service, service_settings, task_settings: task_settings ?? {} },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { inference_id, task_type } = await req.json();
    const es = getESClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (es as any).transport.request({
      method: "DELETE",
      path: `/_inference/${task_type}/${inference_id}`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
