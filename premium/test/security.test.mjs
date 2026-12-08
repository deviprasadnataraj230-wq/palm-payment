import test from 'node:test';import assert from 'node:assert/strict';
import {validUsername,validPassword,validAmount,hashPassword,checkPassword,newToken,tokenHash} from '../server/security.mjs';
test('validates credentials and integer paise',()=>{assert(validUsername('demo_user'));assert(!validUsername('<script>'));assert(validPassword('demo-only-123'));assert(!validPassword('short'));assert(validAmount(100));assert(!validAmount(-100));assert(!validAmount(100.1));assert(!validAmount(100001))});
test('passwords use salted hashes',async()=>{const p='demo-only-123';const a=await hashPassword(p),b=await hashPassword(p);assert.notEqual(a,b);assert(await checkPassword(p,a));assert(!await checkPassword('different123',a))});
test('session tokens are random and hashed',()=>{const a=newToken(),b=newToken();assert.notEqual(a,b);assert.equal(tokenHash(a).length,64);assert.notEqual(a,tokenHash(a))});
