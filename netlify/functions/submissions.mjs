import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

const store = getStore({ name: "patriotic-family-wall", consistency: "strong" });
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

export default async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  try {
    if (req.method === "GET") {
      const requestUrl = new URL(req.url);
      const imageId = requestUrl.searchParams.get("image");
      if (imageId) {
        if (!/^[a-f0-9-]{36}$/i.test(imageId)) return new Response("Not found", { status: 404, headers });
        const imageBlob = await store.get(`images/${imageId}`, { type: "blob", consistency: "strong" });
        if (!imageBlob) return new Response("Not found", { status: 404, headers });
        const meta = await store.getMetadata(`images/${imageId}`, { consistency: "strong" });
        const contentType = meta?.metadata?.contentType || "image/jpeg";
        return new Response(imageBlob, { headers: { ...headers, "Content-Type": contentType, "Cache-Control": "public, max-age=3600" } });
      }
      const { blobs } = await store.list({ prefix: "posts/" });
      const posts = [];
      for (const item of blobs) {
        const post = await store.get(item.key, { type: "json", consistency: "strong" });
        if (post) posts.push(post);
      }
      posts.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      return Response.json(posts, { headers });
    }
    if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });

    const form = await req.formData();
    const student = String(form.get("student") || "").trim();
    const phrase = String(form.get("phrase") || "").trim();
    const message = String(form.get("message") || "").trim();
    const photo = form.get("photo");
    if (!student || !phrase || !message || !(photo instanceof File) || !photo.size)
      return Response.json({ error: "أكملي الحقول واختاري الصورة." }, { status: 400, headers });
    if (student.length > 80 || phrase.length > 500 || message.length > 700)
      return Response.json({ error: "تجاوز أحد الحقول الحد المسموح." }, { status: 400, headers });
    if (photo.size > 5 * 1024 * 1024)
      return Response.json({ error: "حجم الصورة أكبر من 5 ميجابايت." }, { status: 400, headers });
    if (!["image/jpeg","image/png","image/webp"].includes(photo.type))
      return Response.json({ error: "نوع الصورة غير مدعوم. استخدمي JPG أو PNG أو WEBP." }, { status: 400, headers });

    const id = randomUUID();
    const imageKey = `images/${id}`;
    await store.set(imageKey, await photo.arrayBuffer(), { metadata: { contentType: photo.type } });
    const post = {
      id, student, phrase, message,
      imageUrl: `/.netlify/functions/submissions?image=${id}`,
      createdAt: new Date().toISOString()
    };
    await store.setJSON(`posts/${id}.json`, post);
    return Response.json({ ok: true }, { status: 201, headers });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "تعذر حفظ المشاركة. حاولي مرة أخرى." }, { status: 500, headers });
  }
};
