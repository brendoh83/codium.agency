import { test } from "node:test";
import assert from "node:assert/strict";
import { chaveMidiaValida, escolherSemCapa } from "./capa-servidor.ts";

const CLI = "f27dd7e1-4b35-4579-89a6-8cc9419fa518";
const U = "885b1020-99ef-4e9c-9e4f-025205b8a1fd";

test("chaveMidiaValida aceita vídeo original e prévia, e nada além disso", () => {
  assert.equal(chaveMidiaValida(`clientes/${CLI}/${U}.mov`), true);
  assert.equal(chaveMidiaValida(`clientes/${CLI}/${U}.mp4`), true);
  assert.equal(chaveMidiaValida(`previa/clientes/${CLI}/${U}.mov.mp4`), true);
  assert.equal(chaveMidiaValida(`capa/clientes/${CLI}/${U}.mov.jpg`), false);
  assert.equal(chaveMidiaValida(`clientes/${CLI}/../${U}.mp4`), false);
  assert.equal(chaveMidiaValida(`clientes/${CLI}/${U}.png`), false);
  assert.equal(chaveMidiaValida("outra-pasta/x.mp4"), false);
});

const agora = new Date("2026-12-18T12:00:00Z");
const ant = "2026-12-01T00:00:00Z";
const fut = "2027-01-01T00:00:00Z";

test("escolherSemCapa: só a versão mais nova, de vídeo, não expirada; usa a prévia quando existe", () => {
  const conteudos = [
    { id: "a", tipo: "video", conteudo_versoes: [
      { numero: 1, r2_key: "k1", expira_em: fut, previa_ok: false },
      { numero: 2, r2_key: "k2", expira_em: fut, previa_ok: true },
    ] },
    { id: "b", tipo: "imagem", conteudo_versoes: [{ numero: 1, r2_key: "k3", expira_em: fut, previa_ok: false }] },
    { id: "c", tipo: "video", conteudo_versoes: [{ numero: 1, r2_key: "k4", expira_em: ant, previa_ok: true }] },
    { id: "d", tipo: "video", conteudo_versoes: [{ numero: 1, r2_key: "k5", expira_em: fut, previa_ok: false }] },
  ];
  assert.deepEqual(escolherSemCapa(conteudos, agora), [
    { key: "k2", fonte: "previa/k2.mp4" },
    { key: "k5", fonte: "k5" },
  ]);
});
