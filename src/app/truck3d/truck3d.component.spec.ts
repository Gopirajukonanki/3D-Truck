import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Truck3dComponent } from './truck3d.component';

describe('Truck3dComponent', () => {
  let component: Truck3dComponent;
  let fixture: ComponentFixture<Truck3dComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ Truck3dComponent ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Truck3dComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
