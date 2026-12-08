import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, mensagemErro } from '../../lib/api';
import { temOQueGuardar, type ConteudoDaNota } from '../../lib/notas-de-compra';

export const CHAVE_DOS_RASCUNHOS = ['almoxarifado', 'rascunhos-de-nota'];

/** Quanto se espera a pessoa parar de digitar antes de guardar. */
const ESPERA_MS = 800;

/** Um UUID v4. `randomUUID` só existe em https; o resto funciona em qualquer lugar. */
export function novoId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = crypto.getRandomValues(new Uint8Array(1))[0] % 16;
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });
}

/**
 * Guarda no servidor o que se digita numa nota ainda não lançada: pouco depois
 * de cada mudança e ao sair da tela, por qualquer caminho (o X, o Fechar, o
 * Esc, outra aba do menu).
 */
export function useRascunhoDaNota(
  rascunho: { id: string; guardado: boolean },
  conteudo: ConteudoDaNota,
) {
  const qc = useQueryClient();
  const { id } = rascunho;
  const json = JSON.stringify(conteudo);
  const [erro, setErro] = useState<string | null>(null);

  const atual = useRef(conteudo);
  atual.current = conteudo;
  /** O que o servidor já tem (ou o que a tela abriu, se nada mudou). */
  const gravado = useRef(json);
  const existe = useRef(rascunho.guardado);
  const parado = useRef(false);
  /** Uma gravação por vez, na ordem: a antiga não pode chegar depois da nova. */
  const fila = useRef<Promise<void>>(Promise.resolve());

  const gravar = useCallback((): Promise<void> => {
    if (parado.current) return fila.current;
    const agora = atual.current;
    const texto = JSON.stringify(agora);
    if (texto === gravado.current) return fila.current;
    gravado.current = texto;
    fila.current = fila.current.then(async () => {
      try {
        if (temOQueGuardar(agora)) {
          await api.put(`/almoxarifado/notas/rascunhos/${id}`, { dados: agora });
          existe.current = true;
        } else if (existe.current) {
          // Esvaziado: não há o que guardar.
          await api.delete(`/almoxarifado/notas/rascunhos/${id}`);
          existe.current = false;
        } else {
          return;
        }
        setErro(null);
        void qc.invalidateQueries({ queryKey: CHAVE_DOS_RASCUNHOS });
      } catch (e) {
        gravado.current = '';
        setErro(mensagemErro(e));
      }
    });
    return fila.current;
  }, [id, qc]);

  useEffect(() => {
    const espera = setTimeout(() => void gravar(), ESPERA_MS);
    return () => clearTimeout(espera);
  }, [json, gravar]);

  useEffect(
    () => () => {
      void gravar();
    },
    [gravar],
  );

  return {
    erro,
    /** Guarda o que falta e segura as próximas gravações. */
    pausar: async () => {
      await gravar();
      parado.current = true;
    },
    retomar: () => {
      parado.current = false;
    },
    /** A nota foi lançada: o rascunho não volta. */
    encerrar: () => {
      parado.current = true;
    },
    descartar: async () => {
      parado.current = true;
      await fila.current;
      if (!existe.current) return;
      try {
        await api.delete(`/almoxarifado/notas/rascunhos/${id}`);
        await qc.invalidateQueries({ queryKey: CHAVE_DOS_RASCUNHOS });
      } catch (e) {
        parado.current = false;
        setErro(mensagemErro(e));
        throw e;
      }
    },
  };
}
