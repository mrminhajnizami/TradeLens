import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Workspace } from './workspace';

type AuthAction = 'login' | 'signup' | 'forgot' | 'password';

@Component({
  selector:'tl-auth',
  imports:[FormsModule,RouterLink],
  templateUrl:'./auth.html',
})
export class Auth {
  readonly store=inject(Workspace);
  private readonly router=inject(Router);
  private readonly route=inject(ActivatedRoute);
  readonly choice=signal<AuthAction>('login');
  readonly action=computed<AuthAction>(()=>this.store.recovery()||this.route.snapshot.queryParamMap.get('account')==='password'?'password':this.choice());
  readonly email=signal('');
  readonly password=signal('');
  readonly busy=signal(false);
  readonly message=signal('');
  readonly error=signal('');
  readonly headings={login:'Sign in',signup:'Create an account',forgot:'Reset your password',password:'Set a new password'};
  readonly buttons={login:'Sign in',signup:'Create account',forgot:'Send reset link',password:'Save password'};

  choose(action:AuthAction){
    this.choice.set(action);
    this.message.set('');
    this.error.set('');
    this.password.set('');
  }

  async continueLocal(){
    await this.store.enterLocal();
    await this.openWorkspace();
  }

  async submit(){
    const action=this.action();
    const email=this.email().trim(), password=this.password();
    if(action!=='password'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
      this.error.set('Enter a valid email address.');return;
    }
    if(action==='login'&&!password||['signup','password'].includes(action)&&password.length<8){
      this.error.set(action==='login'?'Enter your password.':'Use at least 8 characters.');return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try{
      await this.store.authenticate(action,email,password);
      if(action==='forgot')this.message.set('If the account exists, Supabase will email a password reset link.');
      else if(this.store.mode()==='cloud')await this.openWorkspace();
      else this.message.set('Check your email for a verification link. Then return here to sign in.');
    }catch(error){
      this.error.set(error&&typeof error==='object'&&'message' in error?String(error.message):String(error));
    }finally{
      this.password.set('');
      this.busy.set(false);
    }
  }

  private openWorkspace(){
    const next=this.route.snapshot.queryParamMap.get('next');
    return this.router.navigateByUrl(next?.startsWith('/')&&!next.startsWith('//')&&!next.startsWith('/login')?next:'/dashboard');
  }
}
