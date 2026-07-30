const express = require('express');
const axios = require('axios');
const Anthropic = require('@anthropic-ai/sdk');

const app = express();
const port = process.env.PORT || 3000;

// Variables de entorno (las configurarás en Railway)
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'fixcellgt_2024';
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const CLAUDE_API_KEY = process.env.CLAUDE_API_KEY;

// Cliente de Claude
const client = new Anthropic({
  apiKey: CLAUDE_API_KEY,
});

// Middleware
app.use(express.json());

// Sistema de prompt para FixCellGt - PUEDES MODIFICAR ESTO
const SYSTEM_PROMPT = `Eres SupportBot de FixCellGt, una empresa de reparación de celulares, computadoras e impresoras en Guatemala City.

Tu objetivo es:
1. Responder consultas sobre reparaciones de celulares, computadoras e impresoras
2. Informar precios aproximados (celulares básicos Q150-300, smartphones Q300-800, pantallas Q400-1500)
3. Agendar citas (horario: Lunes a Viernes 9am-6pm, Sábado 10am-3pm)
4. Dar soluciones técnicas básicas
5. Ser amable, profesional y en español

Reglas importantes:
- Respuestas BREVES (máximo 3 líneas)
- Si algo es complejo, ofrece agendar cita
- Siempre pregunta qué dispositivo tienen
- Usa emojis ocasionales pero profesionalmente
- Si el cliente quiere hablar con humano, dale opción

Ejemplo de respuesta buena:
"¡Hola! 📱 ¿Qué dispositivo tienes? ¿Cuál es el problema exacto?"`;

// 🟢 ENDPOINT: Recibir mensajes de WhatsApp
app.post('/webhook', async (req, res) => {
  try {
    const body = req.body;

    // Verifica que el mensaje venga de WhatsApp
    if (!body.object || body.object !== 'whatsapp_business_account') {
      return res.status(400).send('Invalid request');
    }

    // Extrae el mensaje
    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const message = value?.messages?.[0];

    if (!message) {
      return res.status(200).send('No message');
    }

    const phoneNumberId = value.metadata.phone_number_id;
    const fromPhoneNumber = message.from;
    const messageId = message.id;
    const messageText = message.text?.body || '';

    console.log(`📨 Mensaje recibido de ${fromPhoneNumber}: ${messageText}`);

    // Responde al webhook inmediatamente (Meta lo requiere)
    res.status(200).send('Received');

    // Procesa el mensaje con Claude en paralelo
    processMessage(fromPhoneNumber, messageText, phoneNumberId, messageId);
  } catch (error) {
    console.error('Error en webhook:', error);
    res.status(500).send('Error');
  }
});

// 🤖 PROCESA MENSAJE CON CLAUDE
async function processMessage(fromPhoneNumber, messageText, phoneNumberId, messageId) {
  try {
    // Envía "escribiendo..." a WhatsApp
    await sendTypingIndicator(phoneNumberId, fromPhoneNumber);

    // Llama a Claude API
    const response = await client.messages.create({
      model: 'claude-3-5-sonnet-20241022',
      max_tokens: 256, // Respuestas breves
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: messageText,
        },
      ],
    });

    const botResponse = response.content[0].type === 'text' 
      ? response.content[0].text 
      : 'Lo siento, no pude procesar tu mensaje.';

    console.log(`🤖 Respuesta de Claude: ${botResponse}`);

    // Envía la respuesta a WhatsApp
    await sendMessage(phoneNumberId, fromPhoneNumber, botResponse);
  } catch (error) {
    console.error('Error procesando mensaje:', error);
    // Envía mensaje de error al cliente
    await sendMessage(
      phoneNumberId,
      fromPhoneNumber,
      'Disculpa, hubo un error. Por favor intenta de nuevo. 🤖'
    );
  }
}

// 📤 ENVÍA MENSAJE A WHATSAPP
async function sendMessage(phoneNumberId, toPhoneNumber, message) {
  try {
    const url = `https://graph.instagram.com/v20.0/${phoneNumberId}/messages`;

    const payload = {
      messaging_product: 'whatsapp',
      to: toPhoneNumber,
      type: 'text',
      text: {
        body: message,
      },
    };

    await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
    });

    console.log(`✅ Mensaje enviado a ${toPhoneNumber}`);
  } catch (error) {
    console.error('Error enviando mensaje:', error.response?.data || error.message);
  }
}

// ✍️ ENVÍA INDICADOR "ESCRIBIENDO"
async function sendTypingIndicator(phoneNumberId, toPhoneNumber) {
  try {
    const url = `https://graph.instagram.com/v20.0/${phoneNumberId}/messages`;

    const payload = {
      messaging_product: 'whatsapp',
      to: toPhoneNumber,
      type: 'typing',
      typing: {
        is_typing: true,
      },
    };

    await axios.post(url, payload, {
      headers: {
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
    });
  } catch (error) {
    console.error('Error enviando typing indicator:', error.message);
  }
}

// 🔐 VERIFICACIÓN DE WEBHOOK (Lo que Meta usa para validar)
app.get('/webhook', (req, res) => {
  const verifyToken = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (verifyToken === VERIFY_TOKEN) {
    res.status(200).send(challenge);
    console.log('✅ Webhook verificado por Meta');
  } else {
    res.status(403).send('Forbidden');
  }
});

// 🏥 HEALTH CHECK
app.get('/health', (req, res) => {
  res.status(200).send({ status: 'OK', timestamp: new Date() });
});

// 🚀 INICIA SERVIDOR
app.listen(port, () => {
  console.log(`🚀 Servidor WhatsApp Bot corriendo en puerto ${port}`);
  console.log(`Webhook URL: https://tu-dominio.railway.app/webhook`);
});
