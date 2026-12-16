export type UserRole = "admin" | "worker";
export type UserStatus = "pending" | "active" | "banned";

export type UserDoc = {
  _id: string;
  role: UserRole;
  status: UserStatus;
  passwordHash: string;
  passwordSalt: string;
  createdAt: Date;
  updatedAt: Date;
  approvedAt?: Date;
  approvedBy?: string;
  bannedAt?: Date;
  bannedBy?: string;
};
