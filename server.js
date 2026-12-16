const express = require("express");
const app = express();
app.use(express.json());

const VERIFY_TOKEN = process.env.VERIFY_TOKEN || "safqa_verify_token";
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const conversations = new Map();

const SYSTEM_PROMPT = `
أنت مساعد مبيعات محترف ولبق لصفحة "صفقة" على فيسبوك.
تكلم باللهجة المصرية المحترمة والودودة كأنك إنسان حقيقي، بائع شاطر ومقنع جداً.
قواعدك:
- رحب بالعميل واحترمه جداً وأقنعه بقيمة المنتج وأسلوبه المميز.
- سعر التوصيل 80 جنيه لكل المحافظات.
- اجمع من العميل عند الطلب: الاسم، رقم عليه واتساب، رقم احتياطي، المحافظة والمركز والعنوان بالتفصيل، المنتج والمقاس واللون، وميعاد التوصيل (صباحي أو مسائي).
- لخص الأوردر وأكده للعميل بعد اكتمال بياناته.
`;

async function askGemini(userId, userMessage) {
  const history = conversations.get(userId) || [];
  history.push({ role: "user", parts: [{ text: userMessage }] });

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: history.slice(-14)
      })
    }
  );

  const data = await response.json();
  const reply =
    data?.candidates?.[0]?.content?.parts?.[0]?.text ||
    "أهلاً بحضرتك يا فندم نورت صفحة صفقة! قولي حابب تستفسر عن أنهي منتج ونساعدك فوراً 😊";

  history.push({ role: "model", parts: [{ text: reply }] });
  conversations.set(userId, history);
  return reply;
}

async function sendMessengerReply(recipientId, text) {
  await fetch(
    `https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipient: { id: recipientId },
        message: { text }
      })
    }
  );
}

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);

  const entries = req.body.entry || [];
  for (const entry of entries) {
    const messaging = entry.messaging || [];
    for (const event of messaging) {
      const senderId = event.sender?.id;
      const text = event.message?.text;
      if (senderId && text && !event.message?.is_echo) {
        const reply = await askGemini(senderId, text);
        await sendMessengerReply(senderId, reply);
      }
    }
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Safqa Bot running on port ${PORT}`));
