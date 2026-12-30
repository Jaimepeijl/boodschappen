package nl.boodschappen;

import org.springframework.boot.SpringApplication;

public class TestBoodschappenApplication {

	public static void main(String[] args) {
		SpringApplication.from(BoodschappenApplication::main).with(TestcontainersConfiguration.class, TestUser.class).run(args);
	}

}
