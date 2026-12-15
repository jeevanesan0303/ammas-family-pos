import { api } from '../lib/localStore';
export const authService={
 async changePassword(input:{currentPassword:string;newPassword:string}):Promise<void>{api('auth/password','POST',input);window.location.reload();},
 async changeEmail(newEmail:string):Promise<void>{api('auth/email','POST',{email:newEmail});}
};
0