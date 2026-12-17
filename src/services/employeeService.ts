import { apiAsync } from '../lib/localStore';

import type {
  CreateEmployeeInput,
  CreateEmployeeResult,
  Employee,
  SetEmployeeStatusResult,
  UpdateEmployeeInput,
  UpdateEmployeeResult,
} from '../types';

// ======================================================
// STAFF API REQUEST
// ======================================================

function request<T>(
  action: string,
  id?: string,
  input?: object
): Promise<T> {

  return apiAsync<T>(
      'staff/manage',
      'POST',
      {
        action,
        id,
        input
      }
  );
}

// ======================================================
// EMPLOYEE SERVICE
// ======================================================

export const employeeService = {

  async remove(id: string): Promise<void> {
    await request<{ ok: boolean }>('delete', id);
  },

  // GET ALL STAFF

  async getAll(): Promise<Employee[]> {

    return request<Employee[]>('list');
  },

  // CREATE STAFF

  async create(
    input: CreateEmployeeInput
  ): Promise<CreateEmployeeResult> {

    const {
      password,
      email,
      ...profile
    } = input;

    if (input.userType === 'POS Access') {

      if (!email?.trim()) {

        throw new Error(
          'Login email is required.'
        );
      }

      if (
        !password ||
        password.length < 8
      ) {

        throw new Error(
          'Password must contain at least 8 characters.'
        );
      }

      return request<CreateEmployeeResult>(
        'create',
        undefined,
        {
          ...profile,
          email: email.trim().toLowerCase(),
          password
        }
      );
    }

    // Normal staff does not receive login credentials.

    return request<CreateEmployeeResult>(
      'create',
      undefined,
      {
        ...profile,
        userType: 'Normal',
        permissions: []
      }
    );
  },

  // UPDATE STAFF

  async update(
    employeeId: string,
    input: UpdateEmployeeInput
  ): Promise<UpdateEmployeeResult> {

    const {
      salary: _salary,
      newPassword,
      ...profile
    } = input;

    if (
      newPassword &&
      newPassword.length < 8
    ) {

      throw new Error(
        'Password must contain at least 8 characters.'
      );
    }

    return request<UpdateEmployeeResult>(
      'update',
      employeeId,
      {
        ...profile,

        ...(newPassword
          ? { newPassword }
          : {})
      }
    );
  },

  // ACTIVATE / DEACTIVATE STAFF

  async setStatus(
    employeeId: string,
    status: Employee['status']
  ): Promise<SetEmployeeStatusResult> {

    return request<SetEmployeeStatusResult>(
      'status',
      employeeId,
      {
        status
      }
    );
  },

  // UPDATE STAFF PERMISSIONS

  async updatePermissions(
    employeeId: string,
    permissions: string[]
  ): Promise<SetEmployeeStatusResult> {

    return request<SetEmployeeStatusResult>(
      'permissions',
      employeeId,
      {
        permissions
      }
    );
  },
};
