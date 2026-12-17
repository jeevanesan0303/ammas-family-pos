import { api, apiAsync } from '../lib/localStore';
export const authService={
 async changePassword(input:{currentPassword:string;newPassword:string}):Promise<void>{await apiAsync('auth/password','POST',input);},
 async changeEmail(newEmail:string):Promise<void>{api('auth/email','POST',{email:newEmail});}
};
0
