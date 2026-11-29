@extends('layouts.app')
@section('content')
  @include('benefits._form')
  <x-forms.input name="amount" />
@endsection
