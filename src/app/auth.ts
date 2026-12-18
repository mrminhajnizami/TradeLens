import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Workspace } from './workspace';

type AuthAction = 'login' | 'signup' | 'forgot' | 'password';

@Component({
  selector:'tl-auth',
  imports:[FormsModule],
  templateUrl:'./auth.html',
})
export class Auth {
  readonly store=inject(Workspace);
  private readonly router=inject(Router);
  private readonly route=inject(ActivatedRoute);
  readonly choice=signal<AuthAction>('login');
  readonly action=computed<AuthAction>(()=>this.store.recovery()||this.route.snapshot.queryParamMap.get('account')==='password'?'password':this.choice());
  readonly firstName=signal('');
  readonly lastName=signal('');
  readonly email=signal('');
  readonly password=signal('');
  readonly confirmPassword=signal('');
  readonly showPasswords=signal(false);
  readonly googleBusy=signal(false);
  readonly working=computed(()=>this.busy()||this.googleBusy());
  private readonly googleDestination='tradelens-google-destination';
  readonly busy=signal(false);
  readonly message=signal('');
  readonly error=signal(new URLSearchParams(location.search).get('error_description')??
    new URLSearchParams(location.hash.slice(1)).get('error_description')??'');
  readonly headings={login:'Sign in',signup:'Create an account',forgot:'Reset your password',password:'Set a new password'};
  readonly buttons={login:'Sign in',signup:'Create account',forgot:'Send reset link',password:'Save password'};

  constructor(){
    effect(()=>{
      if(this.store.ready()&&this.store.mode()==='cloud'&&this.action()!=='password'&&!this.working()){
        void this.openWorkspace(sessionStorage.getItem(this.googleDestination));
        sessionStorage.removeItem(this.googleDestination);
      }
    });
  }

  choose(action:AuthAction){
    this.choice.set(action);
    this.message.set('');
    this.error.set('');
    this.clearPasswords();
  }

  async continueLocal(){
    sessionStorage.removeItem(this.googleDestination);
    await this.store.enterLocal();
    await this.openWorkspace();
  }

  async continueWithGoogle(){
    if(this.working())return;
    this.googleBusy.set(true);
    this.error.set('');
    this.message.set('');
    try{
      sessionStorage.setItem(this.googleDestination,this.destination());
      await this.store.authenticateWithGoogle();
    }catch(error){
      sessionStorage.removeItem(this.googleDestination);
      this.reportError(error);
      this.googleBusy.set(false);
    }
  }

  async submit(){
    if(this.working())return;
    const action=this.action();
    const firstName=this.firstName().trim(), lastName=this.lastName().trim();
    if(action==='signup'&&(!firstName||!lastName||firstName.length>80||lastName.length>80)){
      this.error.set('Enter a first name and last name, up to 80 characters each.');return;
    }
    const email=this.email().trim(), password=this.password();
    if(action!=='password'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
      this.error.set('Enter a valid email address.');return;
    }
    if(action==='login'&&!password||['signup','password'].includes(action)&&password.length<8){
      this.error.set(action==='login'?'Enter your password.':'Use at least 8 characters.');return;
    }
    if((action==='signup'||action==='password')&&password!==this.confirmPassword()){
      this.error.set('The passwords do not match.');return;
    }
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try{
      await this.store.authenticate(action,email,password,action==='signup'?{firstName,lastName}:undefined);
      if(action==='forgot')this.message.set('If the account exists, Supabase will email a password reset link.');
      else if(this.store.mode()==='cloud')await this.openWorkspace();
      else this.message.set('Check your email for a verification link. Then return here to sign in.');
    }catch(error){
      this.reportError(error);
    }finally{
      this.clearPasswords();
      this.busy.set(false);
    }
  }

  private clearPasswords(){
    this.password.set('');
    this.confirmPassword.set('');
    this.showPasswords.set(false);
  }

  private reportError(error:unknown){
    this.error.set(error&&typeof error==='object'&&'message' in error?String(error.message):String(error));
  }

  private destination(savedNext?:string|null){
    const next=savedNext??this.route.snapshot.queryParamMap.get('next');
    return next?.startsWith('/')&&!next.startsWith('//')&&!next.startsWith('/login')?next:'/dashboard';
  }

  private openWorkspace(savedNext?:string|null){
    return this.router.navigateByUrl(this.destination(savedNext),{replaceUrl:true});
  }
}
