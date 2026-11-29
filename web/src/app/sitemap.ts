import type { MetadataRoute } from "next";
import { listarCategorias, listarPostsParaFeed } from "@/lib/blog";
import { CIDADES } from "@/lib/cidades";
import { SOLUCOES } from "@/lib/solucoes";
import { CAMINHO_SIMULADOR } from "@/lib/simulador/constantes";
import { SITE_URL } from "@/lib/urls";

/**
 * Sitemap do SITE institucional + blog.
 *
 * Só entram páginas públicas e indexáveis: /painel, /master, /login, /cadastro,
 * /recibo e /t (ticket público de um cliente) ficam de fora — são áreas de
 * aplicação, não conteúdo. O robots.txt bloqueia essas rotas explicitamente.
 */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, categorias] = await Promise.all([
    listarPostsParaFeed(500),
    listarCategorias(),
  ]);

  const atualizadoBlog =
    posts.length > 0 ? new Date(posts[0].atualizado_em) : new Date();

  // O site institucional é ONEPAGE: recursos, preços, novidades, sobre e
  // contato são seções da home (as rotas antigas respondem 301 para a âncora).
  // Âncoras NÃO entram no sitemap — `/#precos` é a mesma URL que `/` para o
  // Google, e listar as duas seria pedir para ele escolher uma.
  const institucionais: MetadataRoute.Sitemap = [
    { url: SITE_URL, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/privacidade`, changeFrequency: "yearly", priority: 0.2 },
  ];

  // As páginas de solução (o silo de busca). Prioridade alta e logo abaixo da
  // home: são as páginas comerciais que devem receber o tráfego dos termos de
  // cabeça. O pilar vem primeiro — `priority` não é ranqueamento, mas ordena
  // para o rastreador o que importa mais dentro do próprio site.
  const solucoes: MetadataRoute.Sitemap = SOLUCOES.map((p, i) => ({
    url: `${SITE_URL}${p.caminho}`,
    changeFrequency: "monthly" as const,
    priority: i === 0 ? 0.95 : 0.85,
  }));

  // Páginas de cidade: filhas do pilar, prioridade abaixo das de assunto. São
  // cauda longa ("sistema para estacionamento em <cidade>"), não termo de
  // cabeça — dizer o contrário ao rastreador não as faria ranquear melhor.
  const cidades: MetadataRoute.Sitemap = CIDADES.map((c) => ({
    url: `${SITE_URL}${c.caminho}`,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const blog: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/blog`,
      lastModified: atualizadoBlog,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...categorias.map((c) => ({
      url: `${SITE_URL}/blog/categoria/${c.slug}`,
      lastModified: atualizadoBlog,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...posts.map((p) => ({
      url: `${SITE_URL}/blog/${p.slug}`,
      lastModified: new Date(p.atualizado_em),
      changeFrequency: "monthly" as const,
      priority: p.destaque ? 0.9 : 0.7,
    })),
  ];

  // Ferramenta gratuita: mesma prioridade das páginas de assunto. Fora de
  // SOLUCOES de propósito — não é página do silo (SEO.md §2).
  const simulador: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}${CAMINHO_SIMULADOR}`, changeFrequency: "monthly", priority: 0.85 },
  ];

  return [...institucionais, ...solucoes, ...simulador, ...cidades, ...blog];
}
