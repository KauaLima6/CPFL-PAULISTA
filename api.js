const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');

require('dotenv').config({
    path: path.join(__dirname, '.env')
});

console.log('Arquivo .env existe:', fs.existsSync(path.join(__dirname, '.env')));
console.log('JWT_SECRET carregado:', Boolean(process.env.JWT_SECRET));
console.log('GEMINI_API_KEY carregada:', Boolean(process.env.GEMINI_API_KEY));

if (!process.env.JWT_SECRET) {
    console.error('ERRO: JWT_SECRET não foi encontrado no arquivo .env.');
    process.exit(1);
}

const pool = require('./database');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ================= AUTENTICAÇÃO =================

function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;

    if (!authHeader) {
        return res.status(401).json({
            error: 'Token não informado.'
        });
    }

    const token = authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({
            error: 'Token inválido.'
        });
    }

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({
                error: 'Sessão inválida ou expirada.'
            });
        }

        req.user = user;
        next();
    });
}

function requireTechnician(req, res, next) {
    if (req.user.mode !== 'user') {
        return res.status(403).json({
            error: 'Acesso permitido somente para usuários técnicos.'
        });
    }

    next();
}

// ================= ROTA INICIAL =================

app.get('/', (req, res) => {
    res.json({
        message: 'API CPFL Paulista funcionando!',
        version: '1.0.0'
    });
});

// ================= CADASTRO DE USUÁRIO =================

app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, mat, base, email, pass } = req.body;

        if (!name || !mat || !email || !pass) {
            return res.status(400).json({
                error: 'Preencha todos os campos obrigatórios.'
            });
        }

        const normalizedName = String(name).trim();
        const normalizedMat = String(mat).trim();
        const normalizedBase = base ? String(base).trim() : '';
        const normalizedEmail = String(email).trim().toLowerCase();

        const existing = await pool.query(
            `SELECT id
             FROM users
             WHERE LOWER(TRIM(email)) = LOWER($1)
             OR TRIM(mat::text) = $2
             LIMIT 1`,
            [normalizedEmail, normalizedMat]
        );

        if (existing.rows.length > 0) {
            return res.status(409).json({
                error: 'Matrícula ou e-mail já cadastrado.'
            });
        }

        const hashedPassword = await bcrypt.hash(pass, 12);

        const result = await pool.query(
            `INSERT INTO users
            (name, mat, base, email, password)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, name, mat, base, email`,
            [
                normalizedName,
                normalizedMat,
                normalizedBase,
                normalizedEmail,
                hashedPassword
            ]
        );

        const user = result.rows[0];

        const token = jwt.sign(
            {
                id: user.id,
                mode: 'user'
            },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        return res.status(201).json({
            message: 'Usuário cadastrado com sucesso!',
            token,
            user
        });

    } catch (error) {
        console.error('Erro no cadastro:', error);

        return res.status(500).json({
            error: 'Erro ao cadastrar usuário.'
        });
    }
});

// ================= LOGIN =================

app.post('/api/auth/login', async (req, res) => {
    try {
        const { id, pass } = req.body;

        if (!id || !pass) {
            return res.status(400).json({
                error: 'Informe seu e-mail ou matrícula e senha.'
            });
        }

        const identificador = String(id).trim();

        const result = await pool.query(
            `SELECT id, name, mat, base, email, password
             FROM users
             WHERE LOWER(TRIM(email)) = LOWER($1)
             OR TRIM(mat::text) = $1
             LIMIT 1`,
            [identificador]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                error: 'Credenciais inválidas.'
            });
        }

        const user = result.rows[0];

        const validPassword = await bcrypt.compare(
            pass,
            user.password
        );

        if (!validPassword) {
            return res.status(401).json({
                error: 'Credenciais inválidas.'
            });
        }

        const token = jwt.sign(
            {
                id: user.id,
                mode: 'user'
            },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        return res.json({
            message: 'Login efetuado com sucesso!',
            token,
            user: {
                id: user.id,
                name: user.name,
                mat: user.mat,
                base: user.base,
                email: user.email
            }
        });

    } catch (error) {
        console.error('Erro no login:', error);

        return res.status(500).json({
            error: 'Erro ao efetuar login.'
        });
    }
});

// ================= MODO DEMONSTRAÇÃO =================

// O modo demonstração é controlado pelo frontend.
// Não recebe permissão para cadastrar, editar ou excluir.

// ================= LISTAR RELÉS =================

app.get('/api/relays', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM relays
             ORDER BY updated_at DESC, id DESC`
        );

        const relays = result.rows.map(relay => ({
            id: String(relay.id),
            obra: relay.obra,
            tag: relay.tag,
            model: relay.model,
            ansi: relay.ansi || '',
            panel: relay.panel || '',
            voltage: relay.voltage || '',
            status: relay.status || '',
            notes: relay.notes || '',
            photo: relay.photo || '',
            createdBy: relay.created_by || '',
            updatedAt: new Date(relay.updated_at)
                .toLocaleString('pt-BR', {
                    timeZone: 'America/Sao_Paulo',
                    dateStyle: 'short',
                    timeStyle: 'short'
                })
        }));

        return res.json(relays);

    } catch (error) {
        console.error('Erro ao consultar relés:', error);

        return res.status(500).json({
            error: 'Erro ao consultar relés.'
        });
    }
});

// ================= CONSULTAR UM RELÉ =================

app.get('/api/relays/:id', async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM relays WHERE id = $1',
            [req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: 'Relé não encontrado.'
            });
        }

        return res.json(result.rows[0]);

    } catch (error) {
        console.error('Erro ao consultar relé:', error);

        return res.status(500).json({
            error: 'Erro ao consultar relé.'
        });
    }
});

// ================= CADASTRAR RELÉ =================

app.post(
    '/api/relays',
    authenticateToken,
    requireTechnician,
    async (req, res) => {
        try {
            const {
                obra,
                tag,
                model,
                ansi,
                panel,
                voltage,
                status,
                notes,
                photo
            } = req.body;

            if (!obra || !tag || !model) {
                return res.status(400).json({
                    error: 'Obra, TAG e modelo são obrigatórios.'
                });
            }

            const author = await pool.query(
                'SELECT name, mat FROM users WHERE id = $1',
                [req.user.id]
            );

            if (author.rows.length === 0) {
                return res.status(401).json({
                    error: 'Usuário não encontrado.'
                });
            }

            const user = author.rows[0];

            const createdBy = `${user.name} (Mat. ${user.mat})`;

            const result = await pool.query(
                `INSERT INTO relays
                (obra, tag, model, ansi, panel, voltage,
                 status, notes, photo, created_by, updated_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
                RETURNING *`,
                [
                    obra,
                    tag,
                    model,
                    ansi || '',
                    panel || '',
                    voltage || '125 Vcc',
                    status || 'Em Operação',
                    notes || '',
                    photo || '',
                    createdBy
                ]
            );

            return res.status(201).json({
                message: 'Relé cadastrado com sucesso!',
                relay: result.rows[0]
            });

        } catch (error) {
            console.error('Erro ao cadastrar relé:', error);

            return res.status(500).json({
                error: 'Erro ao cadastrar relé.'
            });
        }
    }
);

// ================= EDITAR RELÉ =================

app.put(
    '/api/relays/:id',
    authenticateToken,
    requireTechnician,
    async (req, res) => {
        try {
            const {
                obra,
                tag,
                model,
                ansi,
                panel,
                voltage,
                status,
                notes,
                photo
            } = req.body;

            const result = await pool.query(
                `UPDATE relays SET
                    obra = $1,
                    tag = $2,
                    model = $3,
                    ansi = $4,
                    panel = $5,
                    voltage = $6,
                    status = $7,
                    notes = $8,
                    photo = $9,
                    updated_at = NOW()
                 WHERE id = $10
                 RETURNING *`,
                [
                    obra,
                    tag,
                    model,
                    ansi || '',
                    panel || '',
                    voltage || '125 Vcc',
                    status,
                    notes || '',
                    photo || '',
                    req.params.id
                ]
            );

            if (result.rows.length === 0) {
                return res.status(404).json({
                    error: 'Relé não encontrado.'
                });
            }

            return res.json({
                message: 'Relé atualizado com sucesso!',
                relay: result.rows[0]
            });

        } catch (error) {
            console.error('Erro ao atualizar relé:', error);

            return res.status(500).json({
                error: 'Erro ao atualizar relé.'
            });
        }
    }
);

// ================= EXCLUIR RELÉ =================

app.delete(
    '/api/relays/:id',
    authenticateToken,
    requireTechnician,
    async (req, res) => {
        try {
            const result = await pool.query(
                'DELETE FROM relays WHERE id = $1 RETURNING id',
                [req.params.id]
            );

            if (result.rows.length === 0) {
                return res.status(404).json({
                    error: 'Relé não encontrado.'
                });
            }

            return res.json({
                message: 'Relé excluído com sucesso!'
            });

        } catch (error) {
            console.error('Erro ao excluir relé:', error);

            return res.status(500).json({
                error: 'Erro ao excluir relé.'
            });
        }
    }
);

// ================= LER PLACA COM GEMINI =================

app.post('/api/ler-placa', async (req, res) => {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            return res.status(500).json({
                error: 'GEMINI_API_KEY não configurada no servidor.'
            });
        }

        const { imageBase64 } = req.body;
        if (!imageBase64) {
            return res.status(400).json({
                error: 'Imagem não enviada.'
            });
        }

        // Separa o cabeçalho data:image/jpeg;base64,... do conteúdo base64 puro
        const match = String(imageBase64).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        const mimeType = match ? match[1] : 'image/jpeg';
        const base64Data = match ? match[2] : imageBase64;

        const prompt = `Analise esta foto de placa ou etiqueta de equipamento elétrico de subestação (ex: relé de proteção, disjuntor, transformador, painel).
Extraia APENAS as informações que estiverem visíveis na imagem e retorne um JSON válido com exatamente estas chaves:
{
  "subestacao": "",
  "bay": "",
  "numOp": "",
  "equipamento": "",
  "marca": "",
  "tipo": "",
  "modelo": "",
  "numSerie": ""
}

Regras:
- Se algum campo NÃO aparecer na imagem, deixe como string vazia "".
- Não invente nem chute informações que não estejam na foto.
- "marca": fabricante (ex: SEL, ABB, SIEMENS, GE, SCHNEIDER, WEG, ALSTOM).
- "modelo": código/modelo do equipamento (ex: SEL-751, REF615, 7SJ62).
- "numSerie": número de série (Serial No, S/N, Nº Série).
- "numOp": número operacional ou TAG (ex: 52-01, 87T-01).
- "bay": bay, alimentador, cubículo ou painel.
- "equipamento": nome do equipamento (ex: Relé de Proteção, Disjuntor).
- "tipo": tipo ou função (ex: Sobrecorrente, Diferencial).
- Retorne SOMENTE o JSON, sem crases e sem texto extra.`;

        const geminiResponse = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    contents: [
                        {
                            parts: [
                                { text: prompt },
                                {
                                    inline_data: {
                                        mime_type: mimeType,
                                        data: base64Data
                                    }
                                }
                            ]
                        }
                    ],
                    generationConfig: {
                        temperature: 0.1,
                        responseMimeType: 'application/json'
                    }
                })
            }
        );

        const geminiData = await geminiResponse.json();

        if (!geminiResponse.ok) {
            console.error('Erro Gemini API:', geminiData);
            return res.status(502).json({
                error: geminiData?.error?.message || 'Erro ao consultar o Gemini.'
            });
        }

        const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const cleanJson = rawText.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleanJson);

        return res.json({
            subestacao: parsed.subestacao || '',
            bay: parsed.bay || '',
            numOp: parsed.numOp || '',
            equipamento: parsed.equipamento || '',
            marca: parsed.marca || '',
            tipo: parsed.tipo || '',
            modelo: parsed.modelo || '',
            numSerie: parsed.numSerie || ''
        });
    } catch (error) {
        console.error('Erro ao ler placa:', error);
        return res.status(500).json({
            error: 'Erro ao analisar a imagem da placa.'
        });
    }
});

// ================= SERVIDOR =================

const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () => {
    console.log(`API CPFL Paulista rodando na porta ${PORT}`);
});