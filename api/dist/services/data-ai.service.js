// Client du service IA de l'équipe Data (FastAPI, dossier ia/). Contrat : son Swagger (/docs)
// Variables lues à l'appel : api/.env est chargé par index.ts après les imports
export class DataAiError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}
export async function postDataAi(path, body) {
    const { DATA_AI_URL, DATA_AI_KEY = '' } = process.env;
    if (!DATA_AI_URL) {
        throw new DataAiError('Service IA non configuré : renseignez DATA_AI_URL dans api/.env.', 503);
    }
    let response;
    try {
        response = await fetch(`${DATA_AI_URL}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-API-Key': DATA_AI_KEY },
            body: JSON.stringify(body),
            // Un petit modèle local répond en quelques secondes ; au-delà, on abandonne
            signal: AbortSignal.timeout(90_000),
        });
    }
    catch {
        throw new DataAiError(`Service IA injoignable (${DATA_AI_URL}) : lancez-le avec npm run ia:dev.`, 503);
    }
    if (!response.ok) {
        let detail = `${response.status}`;
        try {
            const payload = await response.json();
            if (typeof payload === 'object' &&
                payload !== null &&
                'detail' in payload &&
                typeof payload.detail === 'string') {
                detail = payload.detail;
            }
        }
        catch {
            // Corps non JSON : on garde le code HTTP
        }
        throw new DataAiError(`Service IA : ${detail}`, 502);
    }
    return (await response.json());
}
