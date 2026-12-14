// API calls of the blog app (M184). Every route is `/stores/my/blog/...`:
// the store always comes from the creator's session, never from a parameter.
// Contract: plans/blog/BLOG-DESIGN.md section 9.2.

import { api } from '@/lib/api';
import {
  BLOG_API_BASE,
  normalizeOwnerCategories,
  normalizeOwnerCategory,
  normalizeOwnerPost,
  normalizeOwnerPostList,
  normalizeOwnerTag,
  normalizeOwnerTagList,
  normaliseOwnerAuthor,
  normaliseOwnerAuthorList,
  removalRedirectParam,
  type BlogAuthorWrite,
  type BlogCategoryWrite,
  type BlogPostWrite,
  type BlogTagWrite,
  type OwnerAuthor,
  type OwnerAuthorList,
  type OwnerCategory,
  type OwnerPost,
  type OwnerPostList,
  type OwnerTag,
  type OwnerTagList,
  type RemovalRedirect,
} from '@/lib/blog';

const id = (value: string) => encodeURIComponent(value);

function must<T>(value: T | null): T {
  if (value === null) throw new Error('Unexpected response');
  return value;
}

const json = (body: unknown) => JSON.stringify(body);

// ── Posts ───────────────────────────────────────────────────────────────────

/** `query` comes from `blogPostListQuery` (leading `?` included). */
export async function listBlogPosts(token: string, query: string): Promise<OwnerPostList> {
  return normalizeOwnerPostList(await api<unknown>(`${BLOG_API_BASE}/posts${query}`, { token }));
}

export async function getBlogPost(token: string, postId: string): Promise<OwnerPost> {
  return must(normalizeOwnerPost(await api<unknown>(`${BLOG_API_BASE}/posts/${id(postId)}`, { token })));
}

export async function createBlogPost(token: string, body: BlogPostWrite): Promise<OwnerPost> {
  return must(normalizeOwnerPost(await api<unknown>(`${BLOG_API_BASE}/posts`, { method: 'POST', token, body: json(body) })));
}

export async function updateBlogPost(token: string, postId: string, body: BlogPostWrite): Promise<OwnerPost> {
  return must(
    normalizeOwnerPost(await api<unknown>(`${BLOG_API_BASE}/posts/${id(postId)}`, { method: 'PUT', token, body: json(body) })),
  );
}

/** `publishedAt` omitted = keep the stored date, else now (3.3). A future date schedules. */
export async function publishBlogPost(token: string, postId: string, publishedAt?: string | null): Promise<OwnerPost> {
  const body = publishedAt ? { published_at: publishedAt } : {};
  return must(
    normalizeOwnerPost(await api<unknown>(`${BLOG_API_BASE}/posts/${id(postId)}/publish`, { method: 'POST', token, body: json(body) })),
  );
}

/** Back to draft; `redirectTo` only matters for a public post (D17). */
export async function unpublishBlogPost(token: string, postId: string, redirectTo?: RemovalRedirect): Promise<OwnerPost> {
  const body = redirectTo ? { redirect_to: redirectTo } : {};
  return must(
    normalizeOwnerPost(await api<unknown>(`${BLOG_API_BASE}/posts/${id(postId)}/unpublish`, { method: 'POST', token, body: json(body) })),
  );
}

export async function deleteBlogPost(token: string, postId: string, redirect?: RemovalRedirect): Promise<void> {
  const qs = redirect ? `?redirect=${encodeURIComponent(removalRedirectParam(redirect))}` : '';
  await api<unknown>(`${BLOG_API_BASE}/posts/${id(postId)}${qs}`, { method: 'DELETE', token });
}

// ── Categories ──────────────────────────────────────────────────────────────

export async function listBlogCategories(token: string): Promise<OwnerCategory[]> {
  return normalizeOwnerCategories(await api<unknown>(`${BLOG_API_BASE}/categories`, { token }));
}

export async function createBlogCategory(token: string, body: BlogCategoryWrite): Promise<OwnerCategory> {
  return must(normalizeOwnerCategory(await api<unknown>(`${BLOG_API_BASE}/categories`, { method: 'POST', token, body: json(body) })));
}

export async function updateBlogCategory(token: string, categoryId: string, body: BlogCategoryWrite): Promise<OwnerCategory> {
  return must(
    normalizeOwnerCategory(
      await api<unknown>(`${BLOG_API_BASE}/categories/${id(categoryId)}`, { method: 'PUT', token, body: json(body) }),
    ),
  );
}

export async function reorderBlogCategories(
  token: string,
  body: { parent_id: string | null; ids: string[] },
): Promise<OwnerCategory[]> {
  return normalizeOwnerCategories(
    await api<unknown>(`${BLOG_API_BASE}/categories/order`, { method: 'PUT', token, body: json(body) }),
  );
}

export async function deleteBlogCategory(token: string, categoryId: string): Promise<void> {
  await api<unknown>(`${BLOG_API_BASE}/categories/${id(categoryId)}`, { method: 'DELETE', token });
}

// ── Tags ────────────────────────────────────────────────────────────────────

/** `query` comes from `blogTagListQuery` (leading `?` included). */
export async function listBlogTags(token: string, query: string): Promise<OwnerTagList> {
  return normalizeOwnerTagList(await api<unknown>(`${BLOG_API_BASE}/tags${query}`, { token }));
}

export async function createBlogTag(token: string, body: BlogTagWrite): Promise<OwnerTag> {
  return must(normalizeOwnerTag(await api<unknown>(`${BLOG_API_BASE}/tags`, { method: 'POST', token, body: json(body) })));
}

export async function updateBlogTag(token: string, tagId: string, body: BlogTagWrite): Promise<OwnerTag> {
  return must(
    normalizeOwnerTag(await api<unknown>(`${BLOG_API_BASE}/tags/${id(tagId)}`, { method: 'PUT', token, body: json(body) })),
  );
}

export async function deleteBlogTag(token: string, tagId: string): Promise<void> {
  await api<unknown>(`${BLOG_API_BASE}/tags/${id(tagId)}`, { method: 'DELETE', token });
}

// ── Authors (M186) ──────────────────────────────────────────────────────────

/** `query` comes from `blogAuthorListQuery` (leading `?` included). */
export async function listBlogAuthors(token: string, query: string): Promise<OwnerAuthorList> {
  return normaliseOwnerAuthorList(await api<unknown>(`${BLOG_API_BASE}/authors${query}`, { token }));
}

export async function getBlogAuthor(token: string, authorId: string): Promise<OwnerAuthor> {
  return must(normaliseOwnerAuthor(await api<unknown>(`${BLOG_API_BASE}/authors/${id(authorId)}`, { token })));
}

export async function createBlogAuthor(token: string, body: BlogAuthorWrite): Promise<OwnerAuthor> {
  return must(normaliseOwnerAuthor(await api<unknown>(`${BLOG_API_BASE}/authors`, { method: 'POST', token, body: json(body) })));
}

export async function updateBlogAuthor(token: string, authorId: string, body: BlogAuthorWrite): Promise<OwnerAuthor> {
  return must(
    normaliseOwnerAuthor(await api<unknown>(`${BLOG_API_BASE}/authors/${id(authorId)}`, { method: 'PUT', token, body: json(body) })),
  );
}

/** Posts fall back to the store; the old author URLs redirect to the blog (D10). */
export async function deleteBlogAuthor(token: string, authorId: string): Promise<void> {
  await api<unknown>(`${BLOG_API_BASE}/authors/${id(authorId)}`, { method: 'DELETE', token });
}
