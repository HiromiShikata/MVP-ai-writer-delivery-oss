export type UserStatus = 'active' | 'disabled';

export type User = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  status: UserStatus;
};
