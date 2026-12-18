import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

/**
 * A senha nova guardada só até a pessoa ver o aviso (18/12/2026).
 *
 * Quem entra continua sendo conferido pelo hash (bcrypt), que não se desfaz; a
 * cópia daqui é cifrada com AES-256-GCM e só existe para aparecer uma vez no
 * aviso da própria pessoa — visto o aviso, ela é apagada. A chave sai do
 * segredo do JWT e nunca vai ao banco: quem tiver só o banco não lê senha
 * nenhuma.
 */
const VERSAO = 'v1';

function chave(segredo: string): Buffer {
  return scryptSync(segredo, 'ilnet-senhas-v1', 32);
}

export function cifrarSenha(senha: string, segredo: string): string {
  const iv = randomBytes(12);
  const cifra = createCipheriv('aes-256-gcm', chave(segredo), iv);
  const dados = Buffer.concat([cifra.update(senha, 'utf8'), cifra.final()]);
  const tag = cifra.getAuthTag();
  return [VERSAO, iv.toString('base64'), tag.toString('base64'), dados.toString('base64')].join(':');
}

/** Null quando não dá para ler: formato estranho, ou segredo trocado. */
export function decifrarSenha(guardada: string, segredo: string): string | null {
  const [versao, iv, tag, dados] = guardada.split(':');
  if (versao !== VERSAO || !iv || !tag || !dados) return null;
  try {
    const decifra = createDecipheriv('aes-256-gcm', chave(segredo), Buffer.from(iv, 'base64'));
    decifra.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decifra.update(Buffer.from(dados, 'base64')), decifra.final()]).toString('utf8');
  } catch {
    return null;
  }
}
