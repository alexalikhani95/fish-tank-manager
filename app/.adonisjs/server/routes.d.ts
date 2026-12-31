import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'auth.register': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'auth.logout': { paramsTuple?: []; params?: {} }
    'me.show': { paramsTuple?: []; params?: {} }
    'me.update': { paramsTuple?: []; params?: {} }
    'tanks.index': { paramsTuple?: []; params?: {} }
    'tanks.store': { paramsTuple?: []; params?: {} }
    'tanks.show': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'tanks.update': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'tanks.destroy': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'photos.store': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'photos.update': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'photos.destroy': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.index': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.store': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.update': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
    'water_changes.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
    'water_tests.index': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_tests.store': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_tests.update': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
    'water_tests.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
  }
  GET: {
    'me.show': { paramsTuple?: []; params?: {} }
    'tanks.index': { paramsTuple?: []; params?: {} }
    'tanks.show': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.index': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_tests.index': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
  }
  HEAD: {
    'me.show': { paramsTuple?: []; params?: {} }
    'tanks.index': { paramsTuple?: []; params?: {} }
    'tanks.show': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.index': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_tests.index': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
  }
  POST: {
    'auth.register': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'auth.logout': { paramsTuple?: []; params?: {} }
    'tanks.store': { paramsTuple?: []; params?: {} }
    'photos.store': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.store': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_tests.store': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
  }
  PATCH: {
    'me.update': { paramsTuple?: []; params?: {} }
    'tanks.update': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.update': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
    'water_tests.update': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
  }
  DELETE: {
    'tanks.destroy': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'photos.destroy': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
    'water_changes.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
    'water_tests.destroy': { paramsTuple: [ParamValue,ParamValue]; params: {'tankId': ParamValue,'id': ParamValue} }
  }
  PUT: {
    'photos.update': { paramsTuple: [ParamValue]; params: {'tankId': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}