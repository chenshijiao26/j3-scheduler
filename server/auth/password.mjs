/**
 * 密码哈希：统一使用 bcryptjs（cost 10），禁止明文或可逆加密存储。
 */
import bcrypt from 'bcryptjs'

const SALT_ROUNDS = 10

/** 生成密码哈希 */
export async function hashPassword(plain) {
  return bcrypt.hash(plain, SALT_ROUNDS)
}

/** 校验明文密码与哈希是否匹配 */
export async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash)
}
