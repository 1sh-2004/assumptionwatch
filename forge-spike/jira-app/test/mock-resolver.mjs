export default class Resolver { constructor(){ this.d = {}; } define(k, f){ this.d[k] = f; } getDefinitions(){ return this.d; } }
