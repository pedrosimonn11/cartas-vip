
import express from 'express';
import fileUpload from 'express-fileupload';
import PDFKit from 'pdfkit';
import path from 'path';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';
import cors from 'cors';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(cors());
app.use(fileUpload());
app.use(express.static(path.join(__dirname, '../frontend')));

const openai = new OpenAI({
  apiKey: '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'
});

function extractJsonBlock(text) {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No se encontró JSON válido en la respuesta.");
  return match[0];
}

async function extractDataWithOpenAI(buffer) {
    console.log("\n--- SUBIENDO PDF A OPENAI PARA EXTRAER DATOS ---\n");
    const tempFile = path.join(__dirname, 'bono_temp.pdf');
    fs.writeFileSync(tempFile, buffer);

    const uploadedFile = await openai.files.create({
        file: fs.createReadStream(tempFile),
        purpose: "assistants"
    });
    fs.unlinkSync(tempFile);
    console.log("Archivo subido con file_id:", uploadedFile.id);

    const response = await openai.responses.create({
        model: "gpt-4.1",
        input: [
            {
                role: "user",
                content: [
                    { type: "input_text", text: "Extrae hotel, pais, clientes (array), habitacion, proveedor, localizador, fechas (inicio y fin) en JSON." },
                    { type: "input_file", file_id: uploadedFile.id }
                ]
            }
        ]
    });

    const result = response.output_text;
    console.log("\n--- DATOS EXTRAÍDOS ---\n", result);

    const cleanJson = extractJsonBlock(result);
    return JSON.parse(cleanJson);
}

async function generateVipLetter(data) {
    const isSpanish = data.pais.toLowerCase().includes('españa') || data.pais.toLowerCase().includes('spain');

    const prompt = isSpanish ? `
Redacta una carta formal dirigida a un hotel en español con EXACTAMENTE el siguiente formato:

1. Comienza con: Estimados Señores,
2. Párrafo 1: "Nuestros clientes **${data.clientes.join(' & ')}** han elegido **${data.pais}** como destino para su próximo viaje."
3. Párrafo 2: "Se alojarán en su prestigiosa propiedad, **${data.hotel}**, del **${data.fechas.inicio}** al **${data.fechas.fin}**, en una **${data.habitacion}** con desayuno incluido. La reserva fue realizada con el proveedor **${data.proveedor}** y el número de referencia es: **${data.localizador}**."
4. Párrafo 3: "Son clientes muy importantes de nuestra agencia y tienen **VIP status**. Agradeceríamos sinceramente cualquier atención especial que puedan brindarles durante su estancia. Cualquier detalle o servicio personalizado será muy valorado y contribuirá a que su experiencia sea excepcional."
5. Párrafo 4: "Agradeciendo de antemano su colaboración, les saludamos atentamente."

Reglas:
- Separa los párrafos con UNA línea en blanco.
- Pon en negrita solo los datos dinámicos: nombres, país, hotel, fechas, habitación, proveedor, referencia y "VIP status".
- Lenguaje formal y profesional.
` : `
Write a formal hotel letter in English with EXACTLY the following structure and tone:

1. Begin with: Dear Sir/Madam,
2. Paragraph 1: "Our clients **${data.clientes.join(' & ')}** have chosen **${data.pais}** as the destination for their next trip."
3. Paragraph 2: "They will be staying at your esteemed property, **${data.hotel}**, from **${data.fechas.inicio}** to **${data.fechas.fin}**, in a **${data.habitacion}** with breakfast included. The booking was made through the provider **${data.proveedor}** and the reference number is: **${data.localizador}**."
4. Paragraph 3: "They are very important clients of our agency and hold **VIP status**. We would sincerely appreciate it if you could extend special attention to them during their stay. Any thoughtful gesture or personalized service you can offer would be highly valued and will certainly contribute to making their experience truly exceptional."
5. Paragraph 4: "Thanking you in advance for your kind cooperation, we remain" then "Sincerely yours,".

Rules:
- Separate paragraphs with ONE blank line.
- Bold only dynamic data: client names, country, hotel, dates, room type, provider, reference, and "VIP status".
- Use formal, polite language.
`;

    const response = await openai.responses.create({
        model: "gpt-4.1",
        input: [
            {
                role: "user",
                content: [
                    { type: "input_text", text: prompt }
                ]
            }
        ]
    });

    return response.output_text;
}

app.post('/generate', async (req, res) => {
    if (!req.files || !req.files.pdf) return res.status(400).send('No PDF uploaded.');
    try {
        const data = await extractDataWithOpenAI(req.files.pdf.data);
        const cartaTexto = await generateVipLetter(data);

        const pdfDoc = new PDFKit({ margin: 50 });
        const buffers = [];
        pdfDoc.on('data', buffers.push.bind(buffers));
        pdfDoc.on('end', () => {
            const pdfData = Buffer.concat(buffers);
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', 'attachment; filename="carta-vip.pdf"');
            res.send(pdfData);
        });

        const azulOscuro = '#003366';
        const azulIntermedio = '#1E5AA0';

        // Encabezado
        pdfDoc.fillColor(azulOscuro).font('Helvetica-Bold').fontSize(13).text('ATTN RECEPTION', { underline: true });
        pdfDoc.text(data.hotel.toUpperCase());

        // VIP Clients
        pdfDoc.moveDown(1.5);
        pdfDoc.font('Helvetica-BoldOblique').fontSize(16).fillColor(azulOscuro).text('VIP CLIENTS', { align: 'center' });
        pdfDoc.text(data.clientes.join(' & ').toUpperCase(), { align: 'center' });

        // Carta con párrafos y negritas dinámicas
        pdfDoc.moveDown(1.5);
        pdfDoc.fontSize(12).fillColor(azulIntermedio);

        const paragraphs = cartaTexto.split('\n\n');
        paragraphs.forEach(paragraph => {
            const parts = paragraph.split(/(\*\*.*?\*\*)/g);
            parts.forEach(part => {
                if (part.startsWith('**') && part.endsWith('**')) {
                    pdfDoc.font('Helvetica-Bold').text(part.replace(/\*\*/g, ''), { continued: true });
                    pdfDoc.font('Helvetica');
                } else {
                    pdfDoc.text(part, { continued: true });
                }
            });
            pdfDoc.text('');
            pdfDoc.moveDown(2);
        });

        // Firma 400px
        pdfDoc.moveDown(2);
        pdfDoc.image(path.join(__dirname, 'signature.png'), { width: 400, align: 'left' }); 
        pdfDoc.end();
    } catch (err) {
        console.error("\n--- ERROR EN SERVIDOR ---\n", err);
        res.status(500).send('Error generating VIP letter');
    }
});

app.listen(PORT, () => console.log(`Servidor en http://localhost:${PORT}`));
