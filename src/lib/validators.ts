//The Form Inspector (Zod Validation)
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters long'),
});

export type LoginFormData = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters long').optional(),
  role: z.enum(['ADMIN', 'MEMBER']).optional().default('MEMBER'),
  designation: z.string().optional(),
});

export type RegisterFormData = z.infer<typeof registerSchema>;

export const inviteMemberSchema = z.object({
  name: z.string().trim().max(50, 'Name cannot exceed 50 characters').optional(),
  email: z.string().trim().email('Please enter a valid corporate email address'),
  role: z.enum(['ADMIN', 'MEMBER']).optional().default('MEMBER'),
  designation: z.string().trim().optional(),
});

export type InviteMemberFormData = z.infer<typeof inviteMemberSchema>;

export const setPasswordSchema = z
  .object({
    email: z.string().trim().email('Please enter a valid email address'),
    token: z.string().min(1, 'Invitation token is required'),
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(50).optional(),
    password: z.string().min(6, 'Password must be at least 6 characters long'),
    confirmPassword: z.string().min(6, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type SetPasswordFormData = z.infer<typeof setPasswordSchema>;

export const taskSchemaStep1 = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'Title must be at least 3 characters')
    .max(100, 'Title cannot exceed 100 characters'),
  description: z
    .string()
    .trim()
    .max(2000, 'Description cannot exceed 2000 characters')
    .optional()
    .default(''),
  projectId: z.string().min(1, 'Please select a project'),
});

export const taskSchemaStep2Base = z.object({
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH'], {
    errorMap: () => ({ message: 'Please select a priority level' }),
  }),
  assigneeId: z.string().min(1, 'Please select an assignee'),
  startDate: z.string().optional().default(''),
  dueDate: z.string().min(1, 'Please select a due date'),
});

export const taskSchemaStep2 = taskSchemaStep2Base.refine(
  (data) => {
    if (data.startDate && data.dueDate) {
      return new Date(data.startDate) <= new Date(data.dueDate);
    }
    return true;
  },
  {
    message: 'Start date cannot be after due date',
    path: ['startDate'],
  },
);

export const taskSchemaStep3 = z.object({
  tags: z.array(z.string()).optional().default([]),
});

export const createTaskFullSchema = taskSchemaStep1
  .merge(taskSchemaStep2Base)
  .merge(taskSchemaStep3)
  .extend({
    status: z.string().min(1, 'Status is required').default('TODO'),
  })
  .refine(
    (data) => {
      if (data.startDate && data.dueDate) {
        return new Date(data.startDate) <= new Date(data.dueDate);
      }
      return true;
    },
    {
      message: 'Start date cannot be after due date',
      path: ['startDate'],
    },
  );

export type CreateTaskFormData = z.infer<typeof createTaskFullSchema>;

export const updateTaskStatusSchema = z.object({
  status: z.string().min(1, 'Status is required'),
});

export const createColumnSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Column name must be at least 2 characters')
    .max(30, 'Column name cannot exceed 30 characters')
    .regex(/^[A-Za-z\s]+$/, 'Column name can only contain letters and spaces'),
  dotColor: z.string().optional(),
  accentColor: z.string().optional(),
});

export type CreateColumnFormData = z.infer<typeof createColumnSchema>;

export const projectSchema = z.object({
  name: z
    .string()
    .min(3, 'Project name must be at least 3 characters')
    .max(60, 'Project name cannot exceed 60 characters'),
  key: z.string().optional().default(''),
  description: z
    .string()
    .max(2000, 'Description cannot exceed 2000 characters')
    .optional()
    .default(''),
  memberIds: z.array(z.string()).default([]),
});

export type ProjectFormData = z.infer<typeof projectSchema>;
