import { z } from 'zod';
import {
  DEFAULT_TICKET_PRIORITY,
  ROLES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from './domain.js';

export const uuidSchema = z.string().uuid();

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128);
const personNameSchema = z.string().trim().min(2).max(100);

// ---- Auth ----
export const signupSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
}

export interface UserDto {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: (typeof ROLES)[number];
  isActive: boolean;
  createdAt: string;
}

export interface AuthSessionDto {
  user: UserDto;
  organization: OrganizationDto;
}

// ---- Members ----
export const createMemberSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  role: z.enum(ROLES),
  password: passwordSchema,
});
export type CreateMemberInput = z.infer<typeof createMemberSchema>;

export const updateMemberRoleSchema = z.object({
  role: z.enum(ROLES),
});
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

export type MemberDto = UserDto;

// ---- Tickets & Comments ----
export const createTicketSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(1).max(4000),
  priority: z.enum(TICKET_PRIORITIES).default(DEFAULT_TICKET_PRIORITY),
  assigneeId: uuidSchema.nullable().optional(),
});
export type CreateTicketInput = z.infer<typeof createTicketSchema>;

export const updateTicketSchema = z
  .object({
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    assigneeId: uuidSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      data.status !== undefined ||
      data.priority !== undefined ||
      data.assigneeId !== undefined,
    { message: 'At least one field (status, priority, assigneeId) must be provided' },
  );
export type UpdateTicketInput = z.infer<typeof updateTicketSchema>;

export const ticketFilterQuerySchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assigneeId: z.union([z.literal('unassigned'), uuidSchema]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type TicketFilterQuery = z.infer<typeof ticketFilterQuerySchema>;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export interface UserSummaryDto {
  id: string;
  name: string;
  email: string;
  role: (typeof ROLES)[number];
  isActive: boolean;
}

export interface TicketDto {
  id: string;
  organizationId: string;
  title: string;
  description: string;
  status: (typeof TICKET_STATUSES)[number];
  priority: (typeof TICKET_PRIORITIES)[number];
  assignee: UserSummaryDto | null;
  createdBy: UserSummaryDto;
  commentCount: number;
  firstAgentResponseAt: string | null;
  slaDueAt: string | null;
  slaOverdueAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommentDto {
  id: string;
  ticketId: string;
  author: UserSummaryDto;
  body: string;
  createdAt: string;
}

export interface TicketDetailDto {
  ticket: TicketDto;
  comments: CommentDto[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
