import { z } from 'zod';

export const permissionCodes = [
  'userManagement',
  'roleManagement',
  'deliveryChannelManagement',
  'writerManagement',
  'reviewerManagement',
  'sourceMaterialManagement',
  'seriesArticleView',
  'seriesArticleEdit',
  'articleApproval',
  'deliveryScheduling',
] as const;
export const permissionCodeSchema = z.enum(permissionCodes);
export const statusSchema = z.enum(['active', 'suspended']);
export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export const idSchema = z.string().min(1);
export const listQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
});
export const listResponseSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int().nonnegative() });
export const sessionUserSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string().email(),
  isSuperAdmin: z.boolean(),
  tenants: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      roleNames: z.array(z.string()),
      permissions: z.array(permissionCodeSchema),
      deliveryChannelIds: z.array(idSchema),
      isOwner: z.boolean(),
    }),
  ),
});
export const sessionResponseSchema = z.object({
  user: sessionUserSchema,
  featureFlags: z.object({ webOperationMenusEnabled: z.boolean() }),
});
export const loginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});
export const invitationResponseSchema = z.object({
  email: z.string().email(),
  tenantName: z.string(),
  roleName: z.string(),
});
export type InvitationResponse = z.infer<typeof invitationResponseSchema>;
export const invitationAcceptanceSchema = z.object({
  name: z.string().min(1),
  password: z.string().min(12),
});
export const invitationCreateRequestSchema = z.object({
  email: z.string().email(),
  roleId: idSchema,
  deliveryChannelIds: z.array(idSchema),
});
export const invitationCreateResponseSchema = z.object({
  id: idSchema,
  invitationUrl: z.string().url(),
  mailDelivered: z.boolean().optional(),
});
export const passwordResetRequestSchema = z.object({
  email: z.string().email(),
});
export const passwordResetSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(12),
});
export const passwordChangeSchema = z.object({
  currentPassword: z.string(),
  newPassword: z.string().min(12),
});
export const tenantSchema = z.object({
  id: idSchema,
  name: z.string(),
  slug: z.string(),
  status: statusSchema,
});
export const roleSchema = z.object({
  id: idSchema,
  tenantId: idSchema.nullable(),
  name: z.string(),
  permissions: z.array(permissionCodeSchema),
  fixed: z.boolean(),
});
export const roleCreateRequestSchema = z.object({
  name: z.string().min(1),
  permissions: z.array(permissionCodeSchema),
});
export const userSchema = z.object({
  id: idSchema,
  email: z.string().email(),
  name: z.string(),
  status: z.enum(['active', 'disabled']),
  roleIds: z.array(idSchema),
  roleNames: z.array(z.string()),
  deliveryChannelIds: z.array(idSchema),
});
export const deliveryChannelSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  name: z.string(),
  readerDescription: z.string(),
});
export const deliveryChannelCreateRequestSchema = z.object({
  name: z.string().min(1),
  readerDescription: z.string(),
});
export const deliveryStatusUpdateRequestSchema = z.object({
  status: z.literal('canceled'),
});
export const integrationSchema = z.object({
  mode: z.enum(['push', 'pull']),
  endpointUrl: z.string().url().nullable(),
  credentialReference: z.string().nullable(),
});
export const integrationRequestSchema = integrationSchema;
export const apiTokenResponseSchema = z.object({
  id: idSchema,
  apiToken: z.string().min(1),
});
export const writerSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  name: z.string(),
  persona: z.string(),
});
export const writerCreateRequestSchema = z.object({
  name: z.string().min(1),
  persona: z.string(),
});
export const lineEvidenceSchema = z.object({
  lineNumber: z.number().int().positive(),
  sourceType: z.enum(['sourceMaterial', 'writerStyleReferenceArticle', 'none']),
  sourceId: idSchema.nullable(),
  quote: z.string(),
});
export const articleContentSchema = z.object({
  title: z.string(),
  body: z.string(),
  lineEvidences: z.array(lineEvidenceSchema),
});
export const revisionSchema = articleContentSchema.extend({
  id: idSchema,
  articleId: idSchema,
  number: z.number().int().positive(),
  createdByUserId: idSchema.nullable(),
  approvedBy: idSchema.nullable(),
  approvedAt: z.string().datetime().nullable(),
});
export const reviewerSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  name: z.string(),
  viewpoint: z.string(),
  instruction: z.string(),
});
export const reviewerCreateRequestSchema = z.object({
  name: z.string().min(1),
  viewpoint: z.string(),
  instruction: z.string(),
});
export const sourceMaterialSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  kind: z.string(),
  title: z.string(),
  source: z.string(),
  body: z.string(),
  importedAt: z.string().datetime(),
});
export const sourceMaterialCreateRequestSchema = z.object({
  kind: z.string(),
  title: z.string(),
  source: z.string(),
  body: z.string(),
});
export const seriesSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  writerId: idSchema,
  title: z.string(),
  purpose: z.string(),
  articleCount: z.number().int().min(1).max(10),
  planStatus: z.enum(['writing', 'awaitingApproval', 'approved', 'failed']),
  planApprovedBy: idSchema.nullable(),
  planApprovedAt: z.string().datetime().nullable(),
});
export const seriesCreateRequestSchema = z.object({
  writerId: idSchema,
  title: z.string(),
  purpose: z.string(),
  articleCount: z.number().int().min(1).max(10),
  deliveryChannelIds: z.array(idSchema).min(1),
});
export const articleSchema = z.object({
  id: idSchema,
  seriesId: idSchema,
  writerId: idSchema,
  sequence: z.number().int().positive(),
  aim: z.string(),
  status: z.enum([
    'writing',
    'reviewing',
    'awaitingApproval',
    'approved',
    'scheduled',
    'onHold',
    'delivered',
  ]),
});
export const reviewSchema = z.object({
  articleRevisionId: idSchema,
  reviewerId: idSchema,
  deliveryChannelId: idSchema,
  lineComments: z.array(
    z.object({
      lineNumber: z.number().int().positive(),
      severity: z.number().int().min(1).max(5),
      comment: z.string(),
      suggestion: z.string(),
    }),
  ),
  result: z.enum(['noFindings', 'findings']),
});
export const deliverySchema = z.object({
  id: idSchema,
  articleId: idSchema,
  deliveryChannelId: idSchema,
  scheduledAt: z.string().datetime(),
  status: z.enum([
    'scheduled',
    'onHold',
    'sending',
    'sent',
    'failed',
    'canceled',
  ]),
  sentArticleRevisionId: idSchema.nullable(),
  sentCount: z.number().int().nonnegative(),
  openCount: z.number().int().nonnegative(),
  clickCount: z.number().int().nonnegative(),
  applicationCount: z.number().int().nonnegative(),
});
export const deliveryCreateRequestSchema = z.object({
  deliveryChannelId: idSchema,
  scheduledAt: z.string().datetime(),
});
export const deliveryUpdateRequestSchema = z.object({
  scheduledAt: z.string().datetime(),
});
export const deliveryResultRequestSchema = z.object({
  sentCount: z.number().int().nonnegative(),
  openCount: z.number().int().nonnegative(),
  clickCount: z.number().int().nonnegative(),
  applicationCount: z.number().int().nonnegative(),
});
export const deliveryItemSchema = z.object({
  deliveryId: idSchema,
  deliveryChannelId: idSchema,
  scheduledAt: z.string().datetime(),
  title: z.string(),
  body: z.string(),
});
export const deliveryPullResponseSchema = z.object({
  items: z.array(deliveryItemSchema),
  total: z.number().int().nonnegative(),
});
export const approvalRequestSchema = z.object({
  revisionNumber: z.number().int().positive(),
});
export const revisionCreateRequestSchema = articleContentSchema.extend({
  baseRevisionNumber: z.number().int().positive(),
});
export const planApprovalResponseSchema = z.object({
  series: seriesSchema,
  articles: z.array(articleSchema),
});
export const llmUsageSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  purpose: z.string(),
  model: z.string(),
  inputTokens: z.number().int().nonnegative(),
  cachedInputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative(),
  createdAt: z.string().datetime(),
});
export const llmUsageListResponseSchema = listResponseSchema(llmUsageSchema);

export type PermissionCode = z.infer<typeof permissionCodeSchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type InvitationCreateRequest = z.infer<
  typeof invitationCreateRequestSchema
>;
export type Delivery = z.infer<typeof deliverySchema>;
export type DeliveryPullResponse = z.infer<typeof deliveryPullResponseSchema>;
export type ArticleRevision = z.infer<typeof revisionSchema>;
export type Review = z.infer<typeof reviewSchema>;
export type LlmUsage = z.infer<typeof llmUsageSchema>;
