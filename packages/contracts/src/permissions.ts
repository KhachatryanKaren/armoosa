import { ALL_PERMISSIONS, type Permission } from '@armoosa/domain';
import { z } from 'zod';

export const permissionSchema = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);
