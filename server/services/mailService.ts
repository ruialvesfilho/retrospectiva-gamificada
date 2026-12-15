/**
 * Envio de convites por e-mail (Fase 2).
 *
 * Transporte SMTP configurável por ambiente (MAIL_HOST/PORT/USER/PASS/FROM);
 * o provedor concreto é decisão operacional, não de código. Sem configuração,
 * `isMailConfigured()` é falso e o fluxo permanece o link manual copiável.
 * Falhas de envio nunca invalidam o convite: o chamador decide o fallback.
 */
import nodemailer from 'nodemailer';
import { appConfig } from '../config.ts';

export interface SentMailRecord {
    to: string;
    subject: string;
    text: string;
}

/** Caixa de saída inspecionável apenas no modo `MAIL_TRANSPORT=json` (testes). */
export const sentMails: SentMailRecord[] = [];

export function isMailConfigured(): boolean {
    return (
        process.env.MAIL_TRANSPORT?.trim() === 'json' ||
        Boolean(process.env.MAIL_HOST?.trim())
    );
}

function createMailTransport() {
    if (process.env.MAIL_TRANSPORT?.trim() === 'json') {
        return nodemailer.createTransport({ jsonTransport: true });
    }
    const user = process.env.MAIL_USER?.trim();
    const pass = process.env.MAIL_PASS ?? '';
    return nodemailer.createTransport({
        host: process.env.MAIL_HOST?.trim(),
        port: Number(process.env.MAIL_PORT || 587),
        secure: process.env.MAIL_SECURE?.trim() === 'true',
        auth: user ? { user, pass } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
    });
}

export interface SendInvitationEmailResult {
    delivered: boolean;
    /** 'not_configured' quando nenhum remetente está configurado. */
    error?: string;
}

export async function sendInvitationEmail(input: {
    to: string;
    token: string;
}): Promise<SendInvitationEmailResult> {
    if (!isMailConfigured()) {
        return { delivered: false, error: 'not_configured' };
    }
    const baseUrl = appConfig.appUrl.replace(/\/$/, '');
    const link = `${baseUrl}/?invite=${input.token}`;
    const from = process.env.MAIL_FROM?.trim() || 'RetroLabs <nao-responder@retrolabs.local>';
    const subject = 'Você foi convidado para participar de uma organização no RetroLabs';
    const text = [
        'Olá!',
        '',
        'Você recebeu um convite para participar de uma organização no RetroLabs.',
        'Ao aceitar, você entra com a sua conta e já pode participar das retrospectivas do seu time.',
        '',
        `Aceitar o convite: ${link}`,
        '',
        'Este link é pessoal, de uso único e vale por 7 dias. Se você não esperava este convite, basta ignorar este e-mail.',
    ].join('\n');
    try {
        await createMailTransport().sendMail({
            from,
            to: input.to,
            subject,
            text,
        });
        if (process.env.MAIL_TRANSPORT?.trim() === 'json') {
            sentMails.push({ to: input.to, subject, text });
        }
        return { delivered: true };
    } catch (err) {
        console.error('[mail] falha ao enviar convite:', err instanceof Error ? err.message : err);
        return {
            delivered: false,
            error: err instanceof Error ? err.message : 'mail_send_failed',
        };
    }
}
